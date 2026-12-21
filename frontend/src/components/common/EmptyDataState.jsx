export default function EmptyDataState({ message = "Data belum tersedia.", className = "", role = "status" }) {
  return <div role={role} className={`flex items-center justify-center gap-2.5 py-6 text-center text-xs text-slate-400 ${className}`}>
    <i aria-hidden="true" className="fa-solid fa-inbox text-xl leading-none" />
    <span>{message}</span>
  </div>;
}
