type Props = { value: number; min: number; max: number; step: number; onChange: (value: number) => void };

/** A range input whose track fills up to the thumb (globals.css). */
export function Slider({ value, min, max, step, onChange }: Props) {
  const fill = { "--fill": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties;
  return <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.valueAsNumber)} style={fill} />;
}
