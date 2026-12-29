"use client";

export default function SmartFeatureError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-16 lg:px-8">
      <section role="alert" className="rounded-2xl border border-[#F0C7C7] bg-[#FFF4F4] p-6">
        <h1 className="text-xl font-bold text-[#0B1F18]">The Smart Feature could not be opened</h1>
        <p className="mt-3 text-sm leading-6 text-[#64746B]">
          Please try again. Your document is processed locally and is not uploaded.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
