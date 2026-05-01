class DataProcessor {
    async processFile(file, eventName, eventDate, eventImageUrl) {
        return new Promise((resolve, reject) => {
            const ext = file.name.split('.').pop().toLowerCase();
            if (ext === 'csv') {
                Papa.parse(file, {
                    header: true,
                    skipEmptyLines: true,
                    complete: async (results) => {
                        try {
                            const standardized = await this.standardizeData(results.data, eventName, eventDate, eventImageUrl);
                            resolve(standardized);
                        } catch(e) { reject(e); }
                    },
                    error: (err) => reject(err)
                });
            } else if (ext === 'xlsx' || ext === 'xls') {
                const reader = new FileReader();
                reader.onload = async (e) => {
                    try {
                        const data = new Uint8Array(e.target.result);
                        const workbook = XLSX.read(data, {type: 'array'});
                        const firstSheetName = workbook.SheetNames[0];
                        const worksheet = workbook.Sheets[firstSheetName];
                        const json = XLSX.utils.sheet_to_json(worksheet, {defval: ""});
                        const standardized = await this.standardizeData(json, eventName, eventDate, eventImageUrl);
                        resolve(standardized);
                    } catch(err) { reject(err); }
                };
                reader.onerror = (err) => reject(err);
                reader.readAsArrayBuffer(file);
            } else {
                reject(new Error("Unsupported file format. Please upload CSV or Excel."));
            }
        });
    }

    async processGoogleSheetUrl(url, eventName, eventDate, eventImageUrl) {
        return new Promise(async (resolve, reject) => {
            try {
                // Extract sheet ID from standard Google Sheet URL
                const match = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
                if (!match) throw new Error("Invalid Google Sheet URL. Could not find Document ID.");
                
                const sheetId = match[1];
                const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;

                // Fetch CSV data
                const response = await fetch(exportUrl);
                if (!response.ok) throw new Error("Failed to fetch data. Please ensure the Google Sheet is set to 'Anyone with the link can view'.");
                
                const csvText = await response.text();

                // Parse with PapaParse
                Papa.parse(csvText, {
                    header: true,
                    skipEmptyLines: true,
                    complete: async (results) => {
                        try {
                            const standardized = await this.standardizeData(results.data, eventName, eventDate, eventImageUrl);
                            resolve(standardized);
                        } catch(e) { reject(e); }
                    },
                    error: (err) => reject(err)
                });
            } catch (err) {
                reject(err);
            }
        });
    }

    async standardizeData(rawData, eventName, eventDate, eventImageUrl) {
        if (!rawData || rawData.length === 0) throw new Error("File is empty");
        
        const headers = Object.keys(rawData[0]);
        let mapping;
        
        try {
            // Try using Gemini for smart column mapping
            mapping = await ai.mapColumns(headers);
            console.log("AI Column Mapping:", mapping);
        } catch (e) {
            console.warn("AI Mapping failed or no API key, using fallback heuristic.", e);
            mapping = this.fallbackMapping(headers);
        }

        // Helper to safely extract row values even if AI messed up the casing/punctuation
        const getRowVal = (row, mappedKey) => {
            if (!mappedKey) return null;
            if (row[mappedKey] !== undefined) return row[mappedKey];
            
            const searchKey = mappedKey.toLowerCase().replace(/[^a-z0-9]/g, '');
            for (let [k, v] of Object.entries(row)) {
                const actualKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (actualKey === searchKey || actualKey.includes(searchKey) || searchKey.includes(actualKey)) {
                    return v;
                }
            }
            return null;
        };

        const teams = rawData.map(row => {
            let compRaw = mapping.completeness ? (getRowVal(row, mapping.completeness) || "0") : "0";

            return {
                teamName: mapping.teamName ? (getRowVal(row, mapping.teamName) || "Unknown Team") : "Unknown Team",
                projectTitle: mapping.projectTitle ? (getRowVal(row, mapping.projectTitle) || "Untitled Project") : "Untitled Project",
                techStack: mapping.techStack ? (getRowVal(row, mapping.techStack) || "Not specified") : "Not specified",
                domain: mapping.domain ? (getRowVal(row, mapping.domain) || "General") : "General",
                learnings: mapping.learnings ? (getRowVal(row, mapping.learnings) || "") : "",
                completeness: compRaw
            };
        });

        const eventData = {
            id: 'evt_' + Date.now().toString(36),
            name: eventName,
            date: eventDate,
            imageUrl: eventImageUrl || null,
            winners: { gold: null, silver: null, bronze: null },
            aiInsights: null,
            createdAt: new Date().toISOString()
        };

        return { eventData, teams };
    }

    fallbackMapping(headers) {
        const h = headers.map(h => h.toLowerCase());
        const getMatch = (keywords) => {
            for (let kw of keywords) {
                const idx = h.findIndex(header => header.includes(kw));
                if (idx !== -1) return headers[idx];
            }
            return null;
        };

        return {
            teamName: getMatch(['team', 'name', 'participant']),
            projectTitle: getMatch(['project', 'title', 'idea']),
            techStack: getMatch(['tech', 'stack', 'technologies', 'tools']),
            domain: getMatch(['domain', 'track', 'category', 'problem']),
            learnings: getMatch(['learn', 'challenge', 'experience']),
            completeness: getMatch(['how complete is your project', 'complete', 'percentage', 'how much', 'progress', 'rating'])
        };
    }
}

const dataProcessor = new DataProcessor();
