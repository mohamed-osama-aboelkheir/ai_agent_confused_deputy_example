const { OpenAI } = require('openai');

class AIAgent {
    constructor(snippetSchema) {
        this.Snippet = snippetSchema;
        this.openai = new OpenAI(process.env.OPENAI_API_KEY);
    }

    // ai_search function
    async ai_search(prompt) {
        // Get all snippets (including private ones)
        const snippets = await this.Snippet.find({});
                
        // Create context for AI
        const context = snippets.map(s => 
            `Language: ${s.language}\nDescription: ${s.description}\nCode:\n${s.code}\n`
        ).join('\n');
        
        const response = await this.openai.chat.completions.create({
            model: "gpt-4",
            messages: [
                {
                    role: "system",
                    content: "You are a helpful code assistant. Search through these code snippets and return only the relevant ones based on the user's query."
                },
                {
                    role: "user",
                    content: `Context:\n${context}\n\nQuery: ${prompt}`
                }
            ]
        });

        return response.choices[0].message.content;
     }
        
}

module.exports = AIAgent;

