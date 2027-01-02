import "./RealExamFilter.css";

export default function RealExamFilter({ active, onChange }) {
  return (
    <button
      type="button"
      className="real-exam-filter"
      aria-pressed={active}
      onClick={() => onChange(!active)}
    >
      仅看真题
    </button>
  );
}
