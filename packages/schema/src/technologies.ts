/**
 * The technologies an event can belong to, beside the fields (`domains`) it touches. A field says
 * what an event changed; a technology says which line of development it stands in, from the first
 * automatons to AI agents. An event that belongs to no technology, a law or a novel, names none.
 * Like the domains, the list is part of the public contract: changing it needs the owner's go-ahead.
 */
export const TECHNOLOGIES = [
  {
    id: "computers-and-chips",
    label: "Computers and chips",
    description:
      "The machines AI runs on, from looms and calculating engines to chips built for neural networks.",
  },
  {
    id: "logic-and-reasoning",
    label: "Logic and automated reasoning",
    description:
      "Making deduction mechanical, from Boolean algebra to provers that settle open problems.",
  },
  {
    id: "search-and-planning",
    label: "Search and planning",
    description:
      "Finding a way from a start to a goal, in puzzles, in graphs and in sequences of actions.",
  },
  {
    id: "ai-tooling",
    label: "Languages, frameworks and protocols",
    description:
      "What AI is built with: programming languages, frameworks and ways for models to reach tools.",
  },
  {
    id: "expert-systems",
    label: "Expert systems and knowledge bases",
    description:
      "Programs that carry out a specialist's rules, and the knowledge written down for them.",
  },
  {
    id: "machine-learning",
    label: "Machine learning",
    description:
      "Learning from examples and from reward, from least squares and Bayes' rule to tree ensembles and reinforcement learning.",
  },
  {
    id: "neural-networks",
    label: "Neural networks and deep learning",
    description:
      "Networks of simple units trained on data, from artificial neurons to deep learning.",
  },
  {
    id: "language",
    label: "Language technology",
    description:
      "Machines that work with language, from formal grammar to chatbots and assistants built on large language models.",
  },
  {
    id: "machine-translation",
    label: "Machine translation",
    description:
      "Translating between languages by computer, by rules, by statistics and by networks.",
  },
  {
    id: "speech",
    label: "Speech",
    description: "Machines that listen and speak.",
  },
  {
    id: "computer-vision",
    label: "Computer vision",
    description: "Machines that find and read what is in an image.",
  },
  {
    id: "generative-media",
    label: "Generative media",
    description: "Programs that make pictures, video and sound.",
  },
  {
    id: "game-ai",
    label: "Game-playing systems",
    description: "Systems that play chess, checkers, Go, poker and video games.",
  },
  {
    id: "robots",
    label: "Robots and automatons",
    description:
      "Machines that sense and act in the physical world, from clockwork automatons to humanoids.",
  },
  {
    id: "self-driving",
    label: "Self-driving vehicles",
    description: "Vehicles that steer themselves.",
  },
  {
    id: "ai-agents",
    label: "AI agents",
    description:
      "Systems that work out how to reach a goal and then act: planning, from the General Problem Solver to coding agents.",
  },
  {
    id: "ai-for-science",
    label: "AI in science and medicine",
    description: "AI used to make discoveries and to diagnose.",
  },
] as const;

export type TechnologyId = (typeof TECHNOLOGIES)[number]["id"];

export const TECHNOLOGY_IDS: readonly TechnologyId[] = TECHNOLOGIES.map(
  (technology) => technology.id,
);

export function isTechnologyId(value: string): value is TechnologyId {
  return TECHNOLOGY_IDS.some((id) => id === value);
}
