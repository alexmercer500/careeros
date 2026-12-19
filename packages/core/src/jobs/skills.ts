/**
 * Technologies recognised in job postings.
 *
 * Each entry is the display name followed by other spellings. Names that are also
 * ordinary words ("react", "express", "go") are matched case-sensitively or only
 * in an unambiguous form, because a false match is worse than a missed one.
 */
interface SkillDefinition {
  name: string;
  aliases?: string[];
  /** Replaces the default case-insensitive whole-word match. */
  pattern?: RegExp;
}

const SKILLS: SkillDefinition[] = [
  { name: "JavaScript", aliases: ["java script", "es6", "ecmascript"] },
  { name: "TypeScript", aliases: ["type script"] },
  { name: "HTML", aliases: ["html5"] },
  { name: "CSS", aliases: ["css3"] },
  { name: "Sass", aliases: ["scss"], pattern: /\b(?:Sass|SASS|SCSS|scss)\b/ },
  {
    name: "React",
    aliases: ["reactjs", "react.js"],
    pattern: /\bReact(?:JS|\.js)?\b(?! (?:Native|Router|Query))|\breact(?:js|\.js)\b|\bREACT\b/,
  },
  { name: "React Native" },
  { name: "Next.js", aliases: ["nextjs", "next js"] },
  { name: "Vue", aliases: ["vue.js", "vuejs"] },
  { name: "Nuxt", aliases: ["nuxt.js", "nuxtjs"] },
  { name: "Angular", aliases: ["angularjs", "angular.js"] },
  { name: "Svelte", aliases: ["sveltekit"] },
  { name: "Redux", aliases: ["redux toolkit"] },
  { name: "Zustand" },
  { name: "React Router" },
  { name: "TanStack", aliases: ["react query", "tanstack query", "tanstack table"] },
  { name: "Tailwind CSS", aliases: ["tailwind", "tailwindcss"] },
  { name: "Bootstrap", pattern: /\bBootstrap\b(?=\s*(?:[,/;.)]|and\b|or\b|CSS\b|\d|$))/ },
  { name: "Material UI", aliases: ["mui", "material-ui"] },
  { name: "Storybook" },
  { name: "Webpack" },
  { name: "Vite" },
  { name: "jQuery" },
  { name: "D3.js", aliases: ["d3", "d3js"] },
  { name: "Figma" },
  {
    name: "Accessibility",
    aliases: ["wcag", "a11y", "web accessibility"],
    // Alone, the word usually belongs to the employer's equal-opportunity notice.
    pattern:
      /\bWCAG\b|\ba11y\b|\bweb accessibility\b|\baccessibility (?:standards|guidelines|best practices)/i,
  },
  { name: "Micro frontends", aliases: ["micro-frontends", "microfrontends", "micro frontend"] },
  {
    name: "Node.js",
    aliases: ["nodejs", "node js", "node"],
    pattern: /\bnode(?:\.js|js| js)\b|\bNode\b(?=\s*[,/;)])/i,
  },
  {
    name: "Express.js",
    aliases: ["express", "expressjs"],
    pattern: /\b[Ee]xpress(?:\.js|JS|js)\b|[,/(]\s*Express\b/,
  },
  { name: "NestJS", aliases: ["nest.js"] },
  { name: "Fastify" },
  { name: "PHP" },
  { name: "Laravel" },
  { name: "Python" },
  { name: "Django" },
  { name: "Flask" },
  { name: "FastAPI", aliases: ["fast api"] },
  { name: "Java", pattern: /\bJava\b(?!\s?Script)/i },
  { name: "Spring Boot", aliases: ["springboot", "spring framework"] },
  { name: "Kotlin" },
  { name: "Scala" },
  {
    name: "Go",
    aliases: ["golang"],
    pattern: /\b[Gg]olang\b|\bGo\b(?=\s*[,/;)]|\.(?:\s|$))|[,/(]\s*Go\b(?![- ][Tt]o)/,
  },
  { name: "Rust", pattern: /\bRust\b/ },
  { name: "Ruby on Rails", aliases: ["rails", "ruby"], pattern: /\bRuby\b|\bRails\b/ },
  { name: "C#", aliases: ["c sharp"] },
  { name: "C++" },
  { name: ".NET", aliases: ["dotnet", "asp.net", ".net core"] },
  {
    name: "Swift",
    pattern: /\bSwiftUI\b|\bSwift\b(?=\s*[,/;)])|\bSwift (?:and|or) (?:Kotlin|Objective)/,
  },
  { name: "Flutter" },
  { name: "SQL" },
  { name: "PostgreSQL", aliases: ["postgres"] },
  { name: "MySQL" },
  { name: "MongoDB", aliases: ["mongo"] },
  { name: "Redis" },
  { name: "DynamoDB" },
  { name: "Cassandra" },
  { name: "Elasticsearch", aliases: ["elastic search", "opensearch"] },
  { name: "Supabase" },
  { name: "Firebase", aliases: ["firestore"] },
  { name: "Prisma" },
  { name: "GraphQL" },
  {
    name: "REST APIs",
    aliases: ["rest api", "restful", "restful apis", "rest"],
    pattern: /\bREST(?:ful)?\b|\brestful\b|\brest apis?\b/,
  },
  { name: "gRPC" },
  { name: "WebSockets", aliases: ["websocket"] },
  { name: "Microservices", aliases: ["microservice", "micro-services"] },
  { name: "Kafka" },
  { name: "RabbitMQ" },
  { name: "AWS", aliases: ["amazon web services"] },
  { name: "Azure" },
  { name: "Google Cloud", aliases: ["gcp", "google cloud platform"] },
  { name: "Docker" },
  { name: "Kubernetes", aliases: ["k8s"] },
  { name: "Terraform" },
  { name: "Linux" },
  { name: "CI/CD", aliases: ["ci / cd", "continuous integration"] },
  { name: "GitHub Actions" },
  { name: "Jenkins" },
  { name: "Git" },
  { name: "Vercel" },
  { name: "Netlify" },
  { name: "Jest", pattern: /\bJest\b/ },
  { name: "Vitest" },
  { name: "Cypress" },
  { name: "Playwright" },
  { name: "Selenium" },
  { name: "Testing Library", aliases: ["react testing library"] },
  { name: "Datadog" },
  { name: "Grafana" },
  { name: "Machine learning" },
  { name: "PyTorch" },
  { name: "TensorFlow" },
  { name: "LLMs", aliases: ["llm", "large language models", "large language model"] },
  {
    name: "RAG",
    aliases: ["retrieval augmented generation", "retrieval-augmented generation"],
    pattern: /\bRAG\b|\b[Rr]etrieval[- ][Aa]ugmented\b/,
  },
  { name: "LangChain", aliases: ["langchain.js"] },
  { name: "OpenAI API", aliases: ["openai apis"] },
  { name: "Gemini API", aliases: ["gemini apis"] },
  {
    name: "Vector databases",
    aliases: ["vector database", "vector db", "pgvector", "pinecone"],
  },
  { name: "Prompt engineering" },
  {
    name: "Spark",
    aliases: ["apache spark", "pyspark"],
    pattern: /\bApache Spark\b|\bPySpark\b|\bSpark\b(?=\s*[,/;)])/,
  },
  { name: "Airflow" },
  { name: "Snowflake" },
  { name: "Tableau" },
  { name: "Power BI" },
  { name: "Salesforce" },
  { name: "WordPress" },
  { name: "Shopify" },
  { name: "SEO" },
  {
    name: "Agile",
    aliases: ["scrum"],
    pattern: /\bAgile\b|\bScrum\b|\bagile (?:development|methodolog|environment|team)/,
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MATCHERS = SKILLS.map((skill) => ({
  name: skill.name,
  // Symbols such as "+", "#" and "." belong to names like C++ and .NET.
  pattern:
    skill.pattern ??
    new RegExp(
      `(?<![\\w+#.])(?:${[skill.name, ...(skill.aliases ?? [])].map(escapeRegExp).join("|")})(?![\\w+#])`,
      "i",
    ),
}));

const CANONICAL = new Map(
  SKILLS.flatMap((skill) =>
    [skill.name, ...(skill.aliases ?? [])].map((name) => [name.toLowerCase(), skill.name] as const),
  ),
);

export function extractSkillTags(text: string): string[] {
  return MATCHERS.filter((matcher) => matcher.pattern.test(text)).map((matcher) => matcher.name);
}

/** Maps a skill typed by the user onto the name used for job tags. */
export function canonicalSkill(name: string): string {
  const trimmed = name.trim();
  return CANONICAL.get(trimmed.toLowerCase()) ?? trimmed;
}

export interface SkillComparison {
  matched: string[];
  missing: string[];
}

/** Splits a job's skill tags by whether the user's profile has them. */
export function compareSkills(jobTags: string[], profileSkills: string[]): SkillComparison {
  const owned = new Set(profileSkills.map((skill) => canonicalSkill(skill).toLowerCase()));
  const matched: string[] = [];
  const missing: string[] = [];
  for (const tag of jobTags) (owned.has(tag.toLowerCase()) ? matched : missing).push(tag);
  return { matched, missing };
}

/**
 * Orders jobs by skill overlap. The share alone would put a job naming one skill
 * the user has above one naming ten of which they have nine.
 */
export function skillOverlap({ matched, missing }: SkillComparison): number {
  const listed = matched.length + missing.length;
  return listed === 0 ? 0 : matched.length ** 2 / listed;
}
