import { markets, services, type Market, type Service } from "./services.ts";

const serviceQueries: Record<Service, string> = {
  "AI and machine learning": '"AI development" OR "AI implementation" OR "RAG" OR chatbot',
  "Software development": '"software development" OR "SaaS MVP" OR "web application development"',
  "IT consulting and digital transformation":
    '"digital transformation" OR "legacy modernisation" OR "cloud application development"',
  "Business automation": '"workflow automation" OR "process automation" OR "document automation"',
  "Outsourcing and partnerships":
    '"software development partner" OR "outsourced development" OR "white-label development"',
};

const marketTerms: Partial<Record<Market, string>> = {
  India: "India",
  "United States": '"United States" OR US',
  "United Kingdom": '"United Kingdom" OR UK',
  "United Arab Emirates": '"United Arab Emirates" OR UAE',
  Canada: "Canada",
  Australia: "Australia",
};

const braveCountryCodes: Partial<Record<Market, string>> = {
  India: "IN",
  "United States": "US",
  "United Kingdom": "GB",
  "United Arab Emirates": "AE",
  Canada: "CA",
  Australia: "AU",
};

export function buildDiscoverySearch(
  query: string,
  market: string,
  service: string,
): { query: string; countryCode?: string } | null {
  if (!query.trim() || !markets.includes(market as Market) || !services.includes(service as Service)) {
    return null;
  }

  const selectedMarket = market as Market;
  const selectedService = service as Service;
  const searchQuery = [
    `(${query.trim()})`,
    `(${serviceQueries[selectedService]})`,
    marketTerms[selectedMarket] ? `(${marketTerms[selectedMarket]})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    query: searchQuery,
    ...(braveCountryCodes[selectedMarket] ? { countryCode: braveCountryCodes[selectedMarket] } : {}),
  };
}
