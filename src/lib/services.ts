export const services = [
  "AI and machine learning",
  "Software development",
  "IT consulting and digital transformation",
  "Business automation",
  "Outsourcing and partnerships",
] as const;

export const markets = [
  "Any market",
  "India",
  "United States",
  "United Kingdom",
  "United Arab Emirates",
  "Canada",
  "Australia",
] as const;

export type Service = (typeof services)[number];
export type Market = (typeof markets)[number];

export const serviceDetails: Record<Service, string> = {
  "AI and machine learning":
    "Custom AI agents, generative AI applications, chatbots, RAG applications, LLM integration and machine learning solutions",
  "Software development":
    "Custom software, web applications, mobile applications subject to capability review, SaaS, Python/backend and API development, MVPs and product development",
  "IT consulting and digital transformation":
    "Technology consulting, legacy modernisation, system integration, cloud application development and technology implementation",
  "Business automation":
    "Workflow automation, document and invoice processing, customer support automation, data processing and internal operational systems",
  "Outsourcing and partnerships":
    "White-label development, outsourced software development, dedicated development support and long-term maintenance",
};
