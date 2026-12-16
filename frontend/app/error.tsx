"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>Couldn’t load this view</h1>
      <button onClick={reset}>Try again</button> <a href="/">Return home</a>
    </main>
  );
}
