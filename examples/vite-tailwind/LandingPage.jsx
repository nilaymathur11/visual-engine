export default function LandingPage() {
  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <div className="mx-auto max-w-4xl px-6 py-16 sm:px-10 sm:py-24">
        <p className="font-mono text-sm font-semibold text-teal-800">VisualEngine Starter</p>
        <h1 className="mt-5 max-w-2xl text-5xl font-semibold tracking-tight sm:text-7xl">
          A landing page you can edit.
        </h1>
        <p className="mt-6 max-w-lg text-lg leading-8 text-stone-600">
          This example pairs React and Tailwind CSS with the VisualEngine editor.
        </p>
        {import.meta.env.DEV && (
          <details className="mt-8 max-w-xl">
            <summary className="w-fit cursor-pointer list-none rounded-full bg-teal-800 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-800 [&::-webkit-details-marker]:hidden">
              Try the editor
            </summary>
            <form
              action="/"
              method="get"
              className="mt-4 rounded-2xl border border-stone-200 bg-white p-6"
            >
              <input type="hidden" name="ve_edit" value="true" />
              <label htmlFor="studio-key" className="block font-semibold">
                Local editor key
              </label>
              <p id="studio-key-help" className="mt-1 text-sm leading-6 text-stone-600">
                Set <code className="break-all">VISUALENGINE_SECRET_KEY</code> in <code>.env</code>,
                restart Vite, and enter that key here.
              </p>
              <input
                id="studio-key"
                name="ve_secret"
                type="password"
                aria-describedby="studio-key-help"
                required
                className="mt-3 w-full rounded-lg border border-stone-400 px-3 py-2 focus-visible:outline-2 focus-visible:outline-teal-800"
              />
              <button
                type="submit"
                className="mt-4 rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-800"
              >
                Open editor
              </button>
            </form>
          </details>
        )}
      </div>
    </main>
  );
}
