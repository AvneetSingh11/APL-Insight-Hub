# APL Insight Hub

A dashboard for keeping track of event and hackathon participation. You upload a spreadsheet of participants, and it shows how complete each team's project is, how many people took part, and who won. It can also write a short summary of each event using Gemini.

## What it does

- Takes an Excel or CSV file, or a public Google Sheet link
- Shows total teams, total events and average project completeness, with charts for each event
- Has a page per event with the winners, the participant list and an AI summary
- Uses Gemini to map messy column names and write the summaries
- Exports an event report as a PDF

Data is stored in Firebase Firestore.

## Setting it up

It's plain HTML, CSS and JavaScript, so there's no build step. Open `index.html` in your browser, or serve the folder with something like `python -m http.server`.

Then go to **Settings** and add:

1. Your Google Gemini API key
2. Your Firebase config as JSON

The app needs the Firebase config to save anything. Both are kept in your browser's local storage.

After that, open **Upload Data**, give the event a name and a date, and drop in your file.

## Files

- `index.html` has the layout and the different views
- `app.js` handles the interface, navigation and charts
- `dataProcessor.js` reads and cleans the uploaded data
- `database.js` talks to Firestore
- `aiService.js` makes the Gemini calls
- `style.css` is the styling

Built with Chart.js, SheetJS, PapaParse, html2pdf.js and Firebase.
