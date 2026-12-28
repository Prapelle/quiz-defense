import type { ReactNode } from 'react';
import { sceneArtUrl, type SceneArt } from '../data/sceneArt';

export const Stars = ({ count }: { count: number }) => (
  <span className="m-stars" role="img" aria-label={`${count} จาก 3 ดาว`}>{[1, 2, 3].map((n) => <i key={n} className={n <= count ? 'on' : ''}>★</i>)}</span>
);

/** The horizon of a painted battle scene, fading into its ground colour. */
export const Horizon = ({ art }: { art: SceneArt }) => (
  <span className={`m-horizon ${art}`} aria-hidden="true"><i style={{ backgroundImage: `url("${sceneArtUrl(art)}")` }} /></span>
);

export const PageHead = ({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) => (
  <header className="m-head"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{aside}</header>
);

interface StepperProps { label: string; hint: string; value: number; min: number; max: number; step: number; format?: (value: number) => string; onChange: (value: number) => void }
/** Big plus/minus buttons: typing into a number box is awkward on an iPad. */
export function Stepper({ label, hint, value, min, max, step, format = String, onChange }: StepperProps) {
  const set = (next: number) => onChange(Math.max(min, Math.min(max, next)));
  return <div className="m-setting"><span><strong>{label}</strong><small>{hint}</small></span>
    <div className="m-stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= min} aria-label={`ลด${label}`} onClick={() => set(value - step)}>−</button>
      <output>{format(value)}</output>
      <button type="button" disabled={value >= max} aria-label={`เพิ่ม${label}`} onClick={() => set(value + step)}>＋</button>
    </div></div>;
}
