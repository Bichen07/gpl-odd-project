export type ComparisonSettings = {
  perception: "perfect" | "reference";
  fov_deg: number;
  range_m: number;
  delay_s: number;
  brake_mps2: number;
};

export function parseSettings(value: unknown): ComparisonSettings | null {
  if (!value || typeof value !== "object") return null;
  const { perception, fov_deg, range_m, delay_s, brake_mps2 } = value as ComparisonSettings;
  if ((perception !== "perfect" && perception !== "reference") ||
      ![fov_deg, range_m, delay_s, brake_mps2].every(Number.isFinite) ||
      fov_deg <= 0 || fov_deg > 360 || range_m <= 0 || range_m > 200 ||
      delay_s < 0 || delay_s > 5 || brake_mps2 < 0 || brake_mps2 > 12) return null;
  return { perception, fov_deg, range_m, delay_s, brake_mps2 };
}

export function settingSources(settings: ComparisonSettings) {
  return {
    perception: "Demonstrator assumption",
    fov_deg: settings.fov_deg === 120 ? "Illustrative 120° preset" : "User assumption",
    range_m: settings.range_m === 40 ? "Illustrative 40 m preset" : "User assumption",
    delay_s: [0.5, 1].includes(settings.delay_s) ? "Illustrative delay preset" : "User assumption",
    brake_mps2: settings.brake_mps2 === 5
      ? "VSCC Attachment 100 §5.2.1.2 minimum brake command. Achieved deceleration is assumed."
      : settings.brake_mps2 === 8.2
        ? "Project RSS parameters.yaml, not bound to this trial. Achieved deceleration is assumed."
        : settings.brake_mps2 === 0 ? "Constant-speed comparison" : "User assumption",
  };
}
