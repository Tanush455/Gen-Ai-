import Groq from "groq-sdk";
import dotenv from "dotenv";
import { tavily } from "@tavily/core";
import readLine from 'node:readline/promises';

dotenv.config({ path: "./.env" });

const groq = new Groq({ apiKey: process.env.GENAI_API_KEY! });
const tavilyClient = tavily({
    apiKey: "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",
});

async function main() {
    try {
        let messages: any[] = [
            {
                role: "system",
                content: `
        You are a smart assistant. Answer concisely and helpfully.
        You have access to a tool called "webSearch" for real-time information like news, weather, launch dates.
        Use webSearch ONLY when you need current information you don't already know.
        For general questions, just answer normally.
        `,
            },
        ];

        const rl = readLine.createInterface({ input: process.stdin, output: process.stdout });

        console.log("Chat started! Type 'bye' to exit.\n");

        // Main conversation loop
        while (true) {
            const question = await rl.question('You: ');
            
            if (question.toLowerCase().trim() === 'bye') {
                console.log("Goodbye!");
                rl.close();
                break;
            }

            messages.push({
                role: 'user',
                content: question
            });

            // Tool calling loop for current user query
            while (true) {
                const chatCompletion = await groq.chat.completions.create({
                    messages,
                    model: "llama-3.3-70b-versatile", // Updated to supported model
                    tools: [
                        {
                            type: "function",
                            function: {
                                name: "webSearch",
                                description: "Search the internet for real-time information like news, weather, product launches",
                                parameters: {
                                    type: "object",
                                    properties: {
                                        query: { 
                                            type: "string", 
                                            description: "Specific search query for current information" 
                                        },
                                    },
                                    required: ["query"],
                                },
                            },
                        },
                    ],
                    tool_choice: "auto",
                    temperature: 0.1,
                });

                const assistantMessage = chatCompletion.choices[0]?.message;

                if (!assistantMessage) {
                    console.log("No assistant response.");
                    break;
                }

                messages.push(assistantMessage);

                const toolCalls = assistantMessage.tool_calls;

                console.log(assistantMessage);

                // If no tool calls, this is final response - break inner loop
                if (!toolCalls || toolCalls.length === 0) {
                    console.log("\nAI:", assistantMessage.content, "\n");
                    break;
                }

                console.log(`🔍 Processing ${toolCalls.length} tool calls...`);

                // Execute all tool calls in parallel
                for (const toolCall of toolCalls) {
                    const functionName = toolCall.function.name;
                    const args = toolCall.function.arguments;

                    console.log(`   Executing ${functionName}...`);

                    if (functionName === "webSearch") {
                        try {
                            const parsed = JSON.parse(args);
                            const result = await webSearch(parsed.query);
                            
                            messages.push({
                                role: "tool",
                                tool_call_id: toolCall.id,
                                content: result.slice(0, 4000),
                            });
                        } catch (err) {
                            console.error("Tool error:", err);
                            messages.push({
                                role: "tool",
                                tool_call_id: toolCall.id,
                                content: "Error: Could not execute web search.",
                            });
                        }
                    }
                }
            }
        }
    } catch (error) {
        console.error("Error in main:", error);
    }
}

async function webSearch(query: string): Promise<string> {
    try {
        console.log("   Searching:", query);

        const res = await tavilyClient.search(query, {
            maxResults: 3, // Fixed: camelCase
            searchDepth: "basic", // Fixed: camelCase
        });

        if (!res.results || res.results.length === 0) {
            return `No results found for "${query}".`;
        }

        const formatted = res.results
            .map((r: any) =>
                `- ${r.title}: ${r.content?.slice(0, 150) || "No content"}...\n  ${r.url}`
            )
            .join("\n\n");

        return `Search results for "${query}":\n\n${formatted}`;
    } catch (error) {
        console.error("Tavily error:", error);
        return `Search failed for "${query}".`;
    }
}

main();
