class AIService {
    constructor() {
        this.apiKey = localStorage.getItem('gemini_api_key');
    }

    setApiKey(key) {
        this.apiKey = key;
        localStorage.setItem('gemini_api_key', key);
    }

    getApiKey() {
        return this.apiKey;
    }

    async generateContent(prompt) {
        if (!this.apiKey) {
            throw new Error("Gemini API Key is not set. Please set it in Settings.");
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${this.apiKey}`;
        
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{ text: prompt }]
                    }],
                    generationConfig: {
                        temperature: 0.2
                    }
                })
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.error?.message || "Failed to communicate with AI");
            }

            const data = await response.json();
            return data.candidates[0].content.parts[0].text;
        } catch (error) {
            console.error("AI Error:", error);
            throw error;
        }
    }

    async mapColumns(headers) {
        const prompt = `
        I have a spreadsheet with the following column headers:
        [${headers.join(', ')}]
        
        Please map these headers to the following standard fields. Only return a raw JSON object, no markdown formatting, no explanation.
        Standard Fields:
        - teamName (string)
        - projectTitle (string)
        - techStack (string - expects a comma separated list if possible)
        - domain (string - the category or problem statement)
        - learnings (string - text about challenges or learnings)
        - completeness (string - the rating given to each team out of 10, or completeness of the project)
        
        JSON Format example:
        {
           "teamName": "Team Name",
           "projectTitle": "Project Name",
           "techStack": "Tech Stack Used",
           "domain": "Track",
           "learnings": "What did you learn?",
           "completeness": "how complete is your project"
        }
        If a standard field doesn't have a clear match in the provided headers, set its value to null.
        `;

        const responseText = await this.generateContent(prompt);
        try {
            const cleaned = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
            return JSON.parse(cleaned);
        } catch (e) {
            console.error("Failed to parse AI JSON response", responseText);
            throw new Error("AI returned invalid mapping format.");
        }
    }

    async generateEventInsights(teamsData) {
        const texts = teamsData.map(t => t.learnings).filter(t => t && t.trim().length > 5);
        if (texts.length === 0) return "<p>Not enough text data to generate insights.</p>";

        const sampleTexts = texts.slice(0, 30).join('\n---\n');

        const prompt = `
        You are an expert tech event analyst. Analyze these "learnings" and "challenges" submitted by teams at a tech event.
        
        Data:
        ${sampleTexts}

        Provide a concise, professional summary highlighting:
        1. Common Technical Challenges.
        2. Key Learnings.
        3. Overall Sentiment.
        
        Use ONLY raw HTML format (e.g., <h4>, <p>, <ul>, <li>). Do NOT use markdown. Do NOT wrap in \`\`\`html.
        `;

        return await this.generateContent(prompt);
    }
}

const ai = new AIService();
