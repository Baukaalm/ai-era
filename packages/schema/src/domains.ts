/** The fields an event can belong to. The list is part of the public contract: changing it needs the owner's go-ahead. */
export const DOMAINS = [
  {
    id: "foundations",
    label: "Foundations",
    description: "Mathematics, logic and theory of computation that AI builds on.",
  },
  {
    id: "hardware",
    label: "Hardware",
    description: "Machines and chips that made new kinds of computation possible.",
  },
  {
    id: "learning",
    label: "Learning",
    description: "Algorithms and architectures that learn from data or experience.",
  },
  {
    id: "language",
    label: "Language",
    description: "Machines that read, write, translate and converse.",
  },
  {
    id: "vision",
    label: "Vision",
    description: "Machines that perceive and generate images and video.",
  },
  {
    id: "robotics",
    label: "Robotics",
    description: "Machines that sense and act in the physical world.",
  },
  {
    id: "science-medicine",
    label: "Science & medicine",
    description: "What AI changed in research, discovery and healthcare.",
  },
  {
    id: "arts-media",
    label: "Arts & media",
    description: "What AI changed in art, music, games and media.",
  },
  {
    id: "economy-work",
    label: "Economy & work",
    description: "What AI changed in industry, business and jobs.",
  },
  {
    id: "policy-safety",
    label: "Policy & safety",
    description: "Laws, institutions, ethics and safety research around AI.",
  },
] as const;

export type DomainId = (typeof DOMAINS)[number]["id"];

export const DOMAIN_IDS: readonly DomainId[] = DOMAINS.map((domain) => domain.id);

export function isDomainId(value: string): value is DomainId {
  return DOMAIN_IDS.some((id) => id === value);
}
