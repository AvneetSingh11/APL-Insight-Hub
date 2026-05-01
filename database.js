class Database {
    constructor() {
        this.db = null;
        this.initialized = false;
    }

    async init() {
        if (this.initialized) return;

        const configStr = localStorage.getItem('firebase_config');
        if (!configStr) {
            console.warn("Firebase config not found in localStorage. Database will not work.");
            return;
        }

        try {
            const firebaseConfig = JSON.parse(configStr);
            
            // Initialize Firebase if not already initialized
            if (!firebase.apps.length) {
                firebase.initializeApp(firebaseConfig);
            }
            
            this.db = firebase.firestore();
            this.initialized = true;
            console.log("Firebase initialized successfully.");
        } catch (e) {
            console.error("Failed to initialize Firebase:", e);
        }
    }

    async saveEvent(eventData, teamsData, onProgress) {
        if (!this.initialized) await this.init();
        if (!this.db) throw new Error("Database not initialized. Check Firebase settings.");
        
        try {
            const BATCH_LIMIT = 450; 
            
            let batch = this.db.batch();
            let opCount = 0;
            const batchFns = []; // Store functions that return promises
            
            const totalBatches = Math.ceil(teamsData.length / BATCH_LIMIT) || 1;
            let completedBatches = 0;
            
            const eventRef = this.db.collection('events').doc(eventData.id);
            batch.set(eventRef, eventData);
            opCount++;

            for (let i = 0; i < teamsData.length; i++) {
                const team = teamsData[i];
                team.eventId = eventData.id;
                const teamRef = this.db.collection('teams').doc();
                team.id = teamRef.id;
                batch.set(teamRef, team);
                opCount++;

                if (opCount >= BATCH_LIMIT) {
                    const currentBatch = batch; // capture current batch in closure
                    batchFns.push(() => currentBatch.commit().then(() => {
                        completedBatches++;
                        if (onProgress) onProgress(completedBatches, totalBatches);
                    }));
                    batch = this.db.batch();
                    opCount = 0;
                }
            }

            if (opCount > 0) {
                const currentBatch = batch;
                batchFns.push(() => currentBatch.commit().then(() => {
                    completedBatches++;
                    if (onProgress) onProgress(completedBatches, totalBatches);
                }));
            }
            
            const CONCURRENCY_LIMIT = 5;
            for (let i = 0; i < batchFns.length; i += CONCURRENCY_LIMIT) {
                const chunk = batchFns.slice(i, i + CONCURRENCY_LIMIT);
                
                // Add a 15-second timeout to catch Firebase hanging (e.g. if Firestore DB is not created in the console)
                const timeoutPromise = new Promise((_, reject) => {
                    setTimeout(() => reject(new Error("Firebase connection timed out. Please ensure you have clicked 'Create Database' in the Firestore section of your Firebase Console, and that your rules allow writing.")), 15000);
                });
                
                await Promise.race([
                    Promise.all(chunk.map(fn => fn())),
                    timeoutPromise
                ]);
            }
            
            return eventData.id;
        } catch (e) {
            console.error("Error saving event:", e);
            throw e;
        }
    }

    async updateEvent(eventData) {
        if (!this.initialized) await this.init();
        if (!this.db) throw new Error("Database not initialized.");

        try {
            await this.db.collection('events').doc(eventData.id).set(eventData, { merge: true });
        } catch (e) {
            console.error("Error updating event:", e);
            throw e;
        }
    }

    async getAllEvents() {
        if (!this.initialized) await this.init();
        if (!this.db) return [];

        try {
            const snapshot = await this.db.collection('events').orderBy('date', 'desc').get();
            const events = [];
            snapshot.forEach(doc => {
                events.push({ id: doc.id, ...doc.data() });
            });
            return events;
        } catch (e) {
            console.error("Error fetching all events:", e);
            return [];
        }
    }

    async getEvent(eventId) {
        if (!this.initialized) await this.init();
        if (!this.db) throw new Error("Database not initialized.");

        try {
            const doc = await this.db.collection('events').doc(eventId).get();
            if (doc.exists) {
                return { id: doc.id, ...doc.data() };
            } else {
                throw new Error("Event not found");
            }
        } catch (e) {
            console.error("Error fetching event:", e);
            throw e;
        }
    }

    async getTeamsForEvent(eventId) {
        if (!this.initialized) await this.init();
        if (!this.db) return [];

        try {
            const snapshot = await this.db.collection('teams').where('eventId', '==', eventId).get();
            const teams = [];
            snapshot.forEach(doc => {
                teams.push({ id: doc.id, ...doc.data() });
            });
            return teams;
        } catch (e) {
            console.error("Error fetching teams:", e);
            return [];
        }
    }
}

const db = new Database();
