# APL Insight Hub

A browser-based dashboard for tracking hackathon/event participation. Upload participant data, see completeness and participation analytics, and generate AI-written summaries per event.

## Features

- **Upload data** from an Excel/CSV file (drag and drop) or import from a public Google Sheet
- **Dashboard** with total teams, total events, average project completeness, and charts for completeness distribution and participation trends
- **Event pages** with winners, participant list, and an executive AI summary
- **Smart column mapping and insights** powered by the Google Gemini API
- **PDF export** of event reports
- **Storage**: Firebase Firestore (config is saved in your browser's local storage)

## Tech stack

Vanilla JavaScript, HTML and CSS, with Chart.js, SheetJS (xlsx), PapaParse, html2pdf.js, Firebase (Firestore) and the Gemini API. No build step.

## Getting started

1. Clone the repo and open `index.html` in a browser, or serve the folder (e.g. `python -m http.server`).
2. Open **Settings** and paste your Google Gemini API key (needed for AI insights and smart column mapping).
3. Paste your Firebase config JSON in Settings. The app stores its data in Firestore and won't work without it.
4. Go to **Upload Data**, enter an event name and date, and upload your file.

Your Gemini key and Firebase config are saved in your browser's local storage and are only sent to Google/Firebase.

## Project structure

| File | Purpose |
|---|---|
| `index.html` | App layout and views |
| `app.js` | UI logic, navigation, charts |
| `dataProcessor.js` | Parses and cleans uploaded data |
| `database.js` | Firestore storage |
| `aiService.js` | Gemini API calls |
| `style.css` | Styling |
