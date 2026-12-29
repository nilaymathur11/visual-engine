# VisualEngine with Vite, React and Tailwind CSS

This standalone example uses the published `@visualengine/studio` package. It requires Node.js 20.19+ or 22.12+.

1. From this directory (`examples/vite-tailwind`), run `npm install`.
2. Run `npm run dev` and open the URL printed by Vite. The landing page runs without credentials.
3. Create a `.env` file in this directory with `VISUALENGINE_SECRET_KEY=local-demo-only` and restart Vite. Click **Try the editor**, enter `local-demo-only`, and choose **Open editor**. Choose **Skip** if the welcome tour appears. Click the headline, choose **Edit** next to **Submit to AI**, then change the text and click **Save** and **Confirm**. Use the sample key only for local testing.

The edit is written to `LandingPage.jsx`. The component lives at the example root so Studio can save it using the same relative path on Windows and other platforms.

Run `npm run build` to build the landing page for production.
