// Who gets turned away, and who is told to stay away in robots.txt.
// CediCheck is a private tool: nothing on it is meant for search engines, AI companies or scrapers.

/**
 * Names that AI crawlers, AI assistants and AI agents announce themselves with.
 * From the community list at https://github.com/ai-robots-txt/ai.robots.txt (MIT), copied 2026-12-30.
 * New bots appear all the time, so refresh this list from there now and then.
 */
export const AI_BOTS: readonly string[] = [
  "AddSearchBot", "AgentDataBot", "AgentTimes", "AGI Agent", "AI2Bot",
  "AI2Bot-DeepResearchEval", "Ai2Bot-Dolma", "aiHitBot", "AIWebIndex", "amazon-kendra",
  "amazon-QBusiness", "Amazonbot", "AmazonBuyForMe", "Amzn-SearchBot", "Amzn-User",
  "Andibot", "Anomura", "anthropic-ai", "ApifyBot", "ApifyWebsiteContentCrawler",
  "Applebot", "Applebot-Extended", "Aranet-SearchBot", "atlassian-bot", "Awario",
  "AzureAI-SearchBot", "bedrockbot", "bigsur.ai", "BixelBot", "Bravebot",
  "Brightbot", "Brightbot 1.0", "BuddyBot", "Bytespider", "CartAI Agentic Commerce",
  "CCBot", "Channel3Bot", "ChatGLM-Spider", "ChatGPT Agent", "ChatGPT-User",
  "ClarityBot", "Claude-Agent", "Claude-Code", "Claude-SearchBot", "Claude-User",
  "Claude-Web", "ClaudeBot", "CledaraBot", "Cloudflare-AutoRAG", "CloudflareBrowserRenderingCrawler",
  "CloudVertexBot", "Code", "Codex", "cohere-ai", "cohere-training-data-crawler",
  "Cotoyogi", "CragCrawler", "Crawl4AI", "Crawlspace", "Cursor",
  "Datenbank Crawler", "DeepSeekBot", "Devin", "Diffbot", "Diffbot-User",
  "Dot", "DoubaoBot", "DuckAssistBot", "Echobot Bot", "EchoboxBot",
  "ElevenlabsBot", "ElevenlabsCrawler", "ERNIEBot", "ExaBot", "ExaSearchBot",
  "ExaUser", "FacebookBot", "facebookexternalhit", "Factset_spyderbot", "FirecrawlAgent",
  "FreeSerpAIBot", "FriendlyCrawler", "GeistHaus-PageFetcher", "Gemini-Deep-Research", "GeneralRetrievalBot",
  "Google-Agent", "Google-CloudVertexBot", "Google-Extended", "Google-Firebase", "Google-Gemini-CLI",
  "Google-GeminiNotebook", "Google-NotebookLM", "GoogleAgent-Mariner", "GoogleAgent-URLContext", "GoogleOther",
  "GoogleOther-Image", "GoogleOther-Video", "GPTBot", "Grok Bot", "GrokAppAndroid",
  "GrokBot", "Haiku-SearchBot", "HarkBot", "HatchFeed", "HenkBot",
  "Hunyuan", "iAskBot", "iaskspider", "iaskspider/2.0", "ICC-Crawler",
  "ImagesiftBot", "imageSpider", "img2dataset", "Instinct", "ISSCyberRiskCrawler",
  "kagi-fetcher", "Kangaroo Bot", "KeenableBot", "Kimi-Agent", "Kimi-SearchBot",
  "Kimi-User", "KimiBot", "KlaviyoAIBot", "KunatoCrawler", "laion-huggingface-processor",
  "LAIONDownloader", "LCC", "Lightpanda", "Liner-User", "LinerBot",
  "Linguee Bot", "LinkupBot", "Manus-User", "meta-externalagent", "meta-externalfetcher",
  "meta-webindexer", "MiniMaxAgent", "MistralAI-Index", "MistralAI-Training", "MistralAI-User",
  "MistralAI-User/1.0", "MoonshotBot", "Mozilla-Tabstack", "Muse", "MyCentralAIScraperBot",
  "NagetBot", "nbot", "netEstate Imprint Crawler", "newsai", "NotebookLM",
  "NovaAct", "OAI-AdsBot", "OAI-SearchBot", "omgili", "omgilibot",
  "OpenAI", "opencode", "Operator", "PanguBot", "Panscient",
  "panscient.com", "Payhawk Invoice Fetching Agent", "Perplexity-User", "PerplexityBot", "PetalBot",
  "PhindBot", "Poggio-Citations", "Poseidon Research Crawler", "qodercli", "QualifiedBot",
  "Querit-SearchBot", "QueritBot", "QuillBot", "quillbot.com", "QwenBot",
  "Reflectionbot", "SBIntuitionsBot", "Scout", "Scrapy", "ScryBot",
  "SemrushBot-OCOB", "SemrushBot-SWA", "Shap-User", "ShapBot", "Sidetrade indexer bot",
  "Sofya-User", "SofyaBot", "Spider", "SunriseTranscriptionReach", "TavilyBot",
  "Terra Cotta", "TerraCotta", "Thinkbot", "TikTokSpider", "Timpibot",
  "TongyiBot", "Trae", "TwinAgent", "UseAI", "VelenPublicWebCrawler",
  "WARDBot", "Webzio-Extended", "wpbot", "WRTNBot", "xAI-Grok",
  "YaK", "YandexAdditional", "YandexAdditionalBot", "YiBot", "YiyanBot",
  "YouBot", "ZanistaBot",
];

/**
 * Tools that fetch pages without a person behind them. AI scrapers that do not give their
 * own name usually show up as one of these. No real browser uses any of these names.
 */
export const SCRAPING_TOOLS: readonly string[] = [
  "HeadlessChrome", "PhantomJS", "Puppeteer", "Playwright", "Selenium",
  "python-requests", "python-httpx", "python-urllib", "Python", "aiohttp", "httpx", "Scrapy", "trafilatura",
  "curl", "Wget", "HTTrack", "libwww-perl", "lwp-trivial",
  "Go-http-client", "colly", "okhttp", "Java", "Apache-HttpClient", "Jakarta Commons-HttpClient",
  "node", "node-fetch", "undici", "axios", "got", "Deno", "Bun",
  "Ruby", "Faraday", "GuzzleHttp", "reqwest", "PostmanRuntime", "insomnia",
];

/** Search engines that may look, so that they can read the "do not list this site" instruction on every page. */
export const SEARCH_ENGINES: readonly string[] = ["Googlebot", "Bingbot", "DuckDuckBot", "Slurp", "Baiduspider", "YandexBot"];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
}

// A name only counts when it stands on its own, so "Code" matches "Code/1.2" but not "Barcode".
const BLOCKED = new RegExp(`(?<![a-z0-9])(?:${[...AI_BOTS, ...SCRAPING_TOOLS].map(escapeRegExp).join("|")})(?![a-z0-9])`, "i");

/** True when the visitor says it is an AI bot or a scraping tool, or does not say what it is at all. */
export function isBlockedAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent || "").trim();
  if (!ua) return true;
  return BLOCKED.test(ua);
}
