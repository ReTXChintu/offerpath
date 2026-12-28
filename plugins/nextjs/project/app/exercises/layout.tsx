import Link from "next/link";

// Shared frame for every exercise route. Your exercise pages render inside {children}.
export default function ExercisesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="ex-bar">
        <strong>Exercise area</strong>
        <Link href="/">← Back to the guide</Link>
      </div>
      <main className="ex-main">{children}</main>
    </>
  );
}
