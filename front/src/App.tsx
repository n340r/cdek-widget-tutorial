import { Cdek } from "./components";

function App() {
  return (
    <div className="flex items-center justify-items-center min-h-screen font-[family-name:var(--font-geist-sans)]">
      <main className="flex flex-col min-h-screen w-screen gap-8 row-start-2 items-center justify-center">
        <div className="w-full max-w-screen-sm border border-white aspect-square">
          <Cdek />
        </div>
      </main>
    </div>
  );
}

export default App;
