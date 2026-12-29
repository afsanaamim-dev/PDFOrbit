export default function SmartFeatureLoading() {
  return (
    <main className="mx-auto max-w-[1240px] px-5 py-16 lg:px-8" aria-busy="true">
      <p className="text-sm font-semibold text-[#0F4C3A]">Loading Smart Feature...</p>
      <div className="mt-5 h-40 animate-pulse rounded-2xl border border-[#E1E8E4] bg-[#F8FAF9]" />
    </main>
  );
}
