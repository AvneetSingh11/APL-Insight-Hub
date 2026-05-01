class App {
    constructor() {
        this.currentEventId = null;
        this.charts = {};
        // Delay init slightly to ensure DB is ready
        setTimeout(() => this.init(), 100);
    }

    async init() {
        this.setupNavigation();
        this.setupUploadZone();
        
        // Load API Key to UI
        const keyInput = document.getElementById('setting-gemini-key');
        if (ai.getApiKey()) keyInput.value = ai.getApiKey();
        
        // Load Firebase Config to UI
        const fbInput = document.getElementById('setting-firebase-config');
        const fbConfig = localStorage.getItem('firebase_config');
        if (fbConfig) fbInput.value = fbConfig;

        // Ensure database is initialized before fetching
        await db.init();

        await this.refreshDashboard();
    }

    setupNavigation() {
        document.querySelectorAll('.nav-links li').forEach(item => {
            item.addEventListener('click', () => {
                document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));
                item.classList.add('active');
                this.navigateTo(item.dataset.target);
            });
        });
    }

    navigateTo(viewId) {
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.getElementById(viewId).classList.add('active');
        
        const titles = {
            'view-dashboard': 'Dashboard',
            'view-upload': 'Upload Data',
            'view-events': 'Events List',
            'view-settings': 'Settings',
            'view-event-detail': 'Event Report'
        };
        document.getElementById('page-title').innerText = titles[viewId] || 'APL Insight Hub';

        if (viewId === 'view-events') this.loadEventsList();
        if (viewId === 'view-dashboard') this.refreshDashboard();
    }

    saveSettings() {
        const key = document.getElementById('setting-gemini-key').value;
        ai.setApiKey(key);

        const fbConfigRaw = document.getElementById('setting-firebase-config').value;
        if (fbConfigRaw && fbConfigRaw.trim() !== '') {
            try {
                let parsedConfig;
                try {
                    // Try strict JSON parse first
                    parsedConfig = JSON.parse(fbConfigRaw);
                } catch (e) {
                    // Fallback: If they pasted the raw Firebase JS snippet, extract and evaluate the object
                    const match = fbConfigRaw.match(/\{[\s\S]*\}/);
                    const objectStr = match ? match[0] : fbConfigRaw;
                    // Safely evaluate the JS object literal (which allows unquoted keys and comments)
                    parsedConfig = new Function("return " + objectStr)();
                }
                
                // Save it back as strict JSON so database.js can easily parse it later
                localStorage.setItem('firebase_config', JSON.stringify(parsedConfig));
                
                // Update the UI field to show the cleaned JSON
                document.getElementById('setting-firebase-config').value = JSON.stringify(parsedConfig, null, 2);
            } catch (e) {
                alert("Invalid Firebase Configuration format. Please paste the object correctly.");
                return;
            }
        } else {
            localStorage.removeItem('firebase_config');
        }

        alert("Settings saved successfully. If you changed Firebase settings, please refresh the page to apply them.");
    }

    // --- DASHBOARD ---
    async refreshDashboard() {
        const events = await db.getAllEvents();
        document.getElementById('dash-total-events').innerText = events.length;

        let totalTeams = 0;
        let totalCompleteness = 0;
        let compBuckets = { '0-2 pts': 0, '3-5 pts': 0, '6-8 pts': 0, '9-10 pts': 0 };
        let dateCounts = {};

        for (let ev of events) {
            const teams = await db.getTeamsForEvent(ev.id);
            totalTeams += teams.length;
            
            teams.forEach(t => {
                let compRaw = t.completeness || "0";
                let compNum = parseInt(compRaw.toString().replace(/[^0-9]/g, ''), 10);
                if (isNaN(compNum)) compNum = 0;
                
                // For the average/buckets, we still need a 10-point normalization heuristic
                let points = compNum;
                if (points > 10) points = Math.round(points / 10);
                if (points > 10) points = 10;

                totalCompleteness += points;
                
                if (points <= 2) compBuckets['0-2 pts']++;
                else if (points <= 5) compBuckets['3-5 pts']++;
                else if (points <= 8) compBuckets['6-8 pts']++;
                else compBuckets['9-10 pts']++;
            });

            const d = new Date(ev.date).toLocaleDateString();
            dateCounts[d] = (dateCounts[d] || 0) + teams.length;
        }

        document.getElementById('dash-total-teams').innerText = totalTeams;

        if (totalTeams > 0) {
            const avg = (totalCompleteness / totalTeams).toFixed(1);
            document.getElementById('dash-avg-complete').innerText = avg + ' / 10';
        } else {
            document.getElementById('dash-avg-complete').innerText = '0 / 10';
        }

        const compData = [
            ['0-2 pts', compBuckets['0-2 pts']],
            ['3-5 pts', compBuckets['3-5 pts']],
            ['6-8 pts', compBuckets['6-8 pts']],
            ['9-10 pts', compBuckets['9-10 pts']]
        ];

        this.renderCharts(compData, dateCounts);
    }

    renderCharts(compData, dateCounts) {
        if (this.charts.tech) this.charts.tech.destroy();
        if (this.charts.part) this.charts.part.destroy();

        const primary = '#8b5cf6';
        const secondary = '#3b82f6';
        
        Chart.defaults.color = '#94a3b8';
        Chart.defaults.font.family = "'Outfit', sans-serif";

        const ctxTech = document.getElementById('completenessChart').getContext('2d');
        this.charts.tech = new Chart(ctxTech, {
            type: 'bar',
            data: {
                labels: compData.map(t => t[0]),
                datasets: [{
                    label: 'Number of Teams',
                    data: compData.map(t => t[1]),
                    backgroundColor: primary,
                    borderRadius: 6
                }]
            },
            options: { plugins: { legend: { display: false } } }
        });

        const sortedDates = Object.keys(dateCounts).sort((a,b) => new Date(a) - new Date(b));
        const ctxPart = document.getElementById('participationChart').getContext('2d');
        this.charts.part = new Chart(ctxPart, {
            type: 'line',
            data: {
                labels: sortedDates,
                datasets: [{
                    label: 'Total Teams',
                    data: sortedDates.map(d => dateCounts[d]),
                    borderColor: secondary,
                    tension: 0.4,
                    fill: true,
                    backgroundColor: 'rgba(59, 130, 246, 0.1)'
                }]
            }
        });
    }

    // --- UPLOAD LOGIC ---
    setupUploadZone() {
        const dropZone = document.getElementById('drop-zone');
        const fileInput = document.getElementById('file-input');
        const processBtn = document.getElementById('btn-process-data');
        let selectedFile = null;

        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('dragover');
        });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
            if (e.dataTransfer.files.length) {
                selectedFile = e.dataTransfer.files[0];
                updateDisplay();
            }
        });
        fileInput.addEventListener('change', () => {
            if (fileInput.files.length) {
                selectedFile = fileInput.files[0];
                updateDisplay();
            }
        });

        const updateDisplay = () => {
            if (selectedFile) {
                document.getElementById('file-name-display').innerText = selectedFile.name;
                processBtn.disabled = false;
            }
        };

        processBtn.addEventListener('click', async () => {
            const name = document.getElementById('upload-event-name').value || "Unnamed Event";
            const date = document.getElementById('upload-event-date').value || new Date().toISOString().split('T')[0];
            const imageUrl = document.getElementById('upload-event-image').value || null;
            
            const overlay = document.getElementById('processing-overlay');
            const status = document.getElementById('processing-status');
            overlay.classList.remove('hidden');
            
            try {
                status.innerText = "Analyzing headers via AI...";
                const result = await dataProcessor.processFile(selectedFile, name, date, imageUrl);
                
                status.innerText = "Saving to Database...";
                await db.saveEvent(result.eventData, result.teams, (completed, total) => {
                    status.innerText = `Saving to Database... (${completed}/${total} batches)`;
                });
                
                selectedFile = null;
                document.getElementById('file-name-display').innerText = "";
                document.getElementById('upload-event-name').value = "";
                processBtn.disabled = true;
                
                alert("Data processed successfully!");
                document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));
                
                // Wait a tick to allow the UI to paint before blocking it with detail rendering
                setTimeout(() => {
                    this.loadEventDetails(result.eventData.id);
                }, 100);
            } catch (err) {
                console.error(err);
                alert("Error processing file: " + err.message);
            } finally {
                overlay.classList.add('hidden');
            }
        });

        // --- Google Sheet URL Fetch Logic ---
        const fetchUrlBtn = document.getElementById('btn-fetch-url');
        if (fetchUrlBtn) {
            fetchUrlBtn.addEventListener('click', async () => {
                const url = document.getElementById('upload-sheet-url').value;
                if (!url) {
                    alert("Please enter a Google Sheet URL.");
                    return;
                }

                const name = document.getElementById('upload-event-name').value || "Unnamed Event";
                const date = document.getElementById('upload-event-date').value || new Date().toISOString().split('T')[0];
                const imageUrl = document.getElementById('upload-event-image').value || null;
                
                const overlay = document.getElementById('processing-overlay');
                const status = document.getElementById('processing-status');
                overlay.classList.remove('hidden');
                
                try {
                    status.innerText = "Fetching and Analyzing via AI...";
                    const result = await dataProcessor.processGoogleSheetUrl(url, name, date, imageUrl);
                    
                    status.innerText = "Saving to Database...";
                    await db.saveEvent(result.eventData, result.teams, (completed, total) => {
                        status.innerText = `Saving to Database... (${completed}/${total} batches)`;
                    });
                    
                    document.getElementById('upload-sheet-url').value = "";
                    document.getElementById('upload-event-name').value = "";
                    
                    alert("Data fetched and processed successfully!");
                    document.querySelectorAll('.nav-links li').forEach(l => l.classList.remove('active'));
                    
                    setTimeout(() => {
                        this.loadEventDetails(result.eventData.id);
                    }, 100);
                } catch (err) {
                    console.error(err);
                    alert("Error processing URL: " + err.message);
                } finally {
                    overlay.classList.add('hidden');
                }
            });
        }
    }

    // --- EVENTS LIST ---
    async loadEventsList() {
        const events = await db.getAllEvents();
        const tbody = document.getElementById('events-table-body');
        tbody.innerHTML = '';

        for (let ev of events) {
            const teams = await db.getTeamsForEvent(ev.id);
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${ev.name}</strong></td>
                <td>${new Date(ev.date).toLocaleDateString()}</td>
                <td>${teams.length}</td>
                <td>
                    <button class="btn btn-outline" style="padding: 5px 10px; font-size: 12px;" onclick="app.loadEventDetails('${ev.id}')">View Details</button>
                </td>
            `;
            tbody.appendChild(tr);
        }
    }

    // --- EVENT DETAIL / REPORT ---
    async loadEventDetails(eventId) {
        this.currentEventId = eventId;
        this.navigateTo('view-event-detail');
        
        const event = await db.getEvent(eventId);
        const teams = await db.getTeamsForEvent(eventId);

        document.getElementById('detail-event-name').innerText = event.name;
        document.getElementById('detail-event-date').innerText = new Date(event.date).toLocaleDateString();
        document.getElementById('detail-teams-count').innerText = teams.length + ' Teams';

        // Calculate Average Completion for Report
        let totalScore = 0;
        teams.forEach(t => {
            let compNum = parseInt(t.completeness.toString().replace(/[^0-9]/g, ''), 10);
            if (isNaN(compNum)) compNum = 0;
            if (compNum > 10) compNum = Math.round(compNum / 10);
            totalScore += compNum;
        });
        const avg = teams.length > 0 ? (totalScore / teams.length).toFixed(1) : 0;
        document.getElementById('detail-avg-completion-score').innerText = avg + ' / 10';

        const imgEl = document.getElementById('detail-event-image');
        if (event.imageUrl) {
            imgEl.src = event.imageUrl;
            imgEl.style.display = 'block';
        } else {
            imgEl.style.display = 'none';
        }

        const tbody = document.getElementById('teams-table-body');
        
        const selects = ['winner-1', 'winner-2', 'winner-3'].map(id => document.getElementById(id));
        selects.forEach(s => {
            s.innerHTML = '<option value="">Select Team...</option>';
        });

        // Use string HTML concatenation for massive performance boost instead of createElement
        let trHtml = '';
        let optHtml = '';
        
        // Limit display to first 500 rows to prevent browser freeze on massive datasets
        const displayLimit = Math.min(teams.length, 500);

        for (let i = 0; i < displayLimit; i++) {
            const t = teams[i];
            const compRaw = t.completeness || "0";
            
            // Heuristic for progress bar: parse number and decide if it's 0-10 or 0-100
            let compNum = parseInt(compRaw.toString().replace(/[^0-9]/g, ''), 10);
            if (isNaN(compNum)) compNum = 0;
            let barWidth = compNum;
            if (compNum <= 10 && !compRaw.toString().includes('%')) barWidth = compNum * 10;
            if (barWidth > 100) barWidth = 100;
            
            trHtml += `
                <tr>
                    <td><strong>${t.teamName}</strong></td>
                    <td>${t.projectTitle}</td>
                    <td>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <div style="flex: 1; height: 8px; background: rgba(255,255,255,0.1); border-radius: 4px; overflow: hidden;">
                                <div style="width: ${barWidth}%; height: 100%; background: var(--primary);"></div>
                            </div>
                            <span style="font-size: 13px; font-weight: bold; min-width: 40px; color: #94a3b8;">${compRaw}</span>
                        </div>
                    </td>
                </tr>
            `;

            optHtml += `<option value="${t.id}">${t.teamName}</option>`;
        }

        tbody.innerHTML = trHtml;
        selects.forEach(s => {
            s.innerHTML += optHtml;
        });

        // Show a warning if rows were truncated
        if (teams.length > 500) {
            tbody.innerHTML += `<tr><td colspan="4" style="text-align:center; padding:20px; color:#94a3b8; font-style:italic;">Showing 500 of ${teams.length} teams to maintain performance. You can still export the full report.</td></tr>`;
        }

        if (event.winners) {
            if (event.winners.gold) document.getElementById('winner-1').value = event.winners.gold;
            if (event.winners.silver) document.getElementById('winner-2').value = event.winners.silver;
            if (event.winners.bronze) document.getElementById('winner-3').value = event.winners.bronze;
        }

        // Winner Display Sync (for PDF)
        const updateWinnerDisplays = () => {
            ['winner-1', 'winner-2', 'winner-3'].forEach(id => {
                const sel = document.getElementById(id);
                const display = document.getElementById(id + '-display');
                if (sel && sel.selectedIndex > 0) {
                    display.innerText = sel.options[sel.selectedIndex].text;
                } else if (display) {
                    display.innerText = "Not Assigned";
                }
            });
        };
        updateWinnerDisplays();

        const aiBtn = document.getElementById('btn-generate-ai');
        const aiContent = document.getElementById('ai-summary-content');
        
        if (event.aiInsights) {
            aiContent.innerHTML = event.aiInsights;
        } else {
            aiContent.innerHTML = '<p class="placeholder-text">Click "Generate AI Insights" to summarize learnings and challenges from the event data.</p>';
        }

        const newAiBtn = aiBtn.cloneNode(true);
        aiBtn.parentNode.replaceChild(newAiBtn, aiBtn);
        newAiBtn.addEventListener('click', async () => {
            if (!ai.getApiKey()) {
                alert("Please add your Gemini API Key in Settings first.");
                return;
            }
            newAiBtn.disabled = true;
            newAiBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generating...';
            try {
                const html = await ai.generateEventInsights(teams);
                event.aiInsights = html;
                await db.updateEvent(event);
                aiContent.innerHTML = html;
            } catch (e) {
                alert("Error: " + e.message);
            }
            newAiBtn.disabled = false;
            newAiBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Generate AI Insights';
        });

        const saveWinnersBtn = document.getElementById('btn-save-winners');
        const newSaveBtn = saveWinnersBtn.cloneNode(true);
        saveWinnersBtn.parentNode.replaceChild(newSaveBtn, saveWinnersBtn);
        newSaveBtn.addEventListener('click', async () => {
            event.winners = {
                gold: document.getElementById('winner-1').value,
                silver: document.getElementById('winner-2').value,
                bronze: document.getElementById('winner-3').value
            };
            await db.updateEvent(event);
            updateWinnerDisplays();
            alert("Winners saved!");
        });
    }

    downloadReport() {
        const element = document.getElementById('report-content');
        const opt = {
            margin:       0.3,
            filename:     'APL_Event_Report.pdf',
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true, backgroundColor: '#0f172a' },
            jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
        };
        
        // Add a temporary class to fix some dark mode print issues if needed
        element.classList.add('pdf-exporting');
        
        html2pdf().set(opt).from(element).save().then(() => {
            element.classList.remove('pdf-exporting');
        });
    }
}

// Ensure global objects are initialized first
const app = new App();
