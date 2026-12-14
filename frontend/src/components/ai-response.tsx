import type { ReactNode } from "react";

type Tone = "neutral" | "positive" | "warning" | "risk" | "recommendation";
type Block =
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string }
  | { type: "rule" }
  | { type: "table"; rows: string[][] }
  | { type: "heading"; level: number; text: string };

const toneClasses: Record<Tone, string> = {
  neutral: "border-slate-700/70 bg-slate-900/50",
  positive: "border-emerald-500/30 bg-emerald-500/[0.07]",
  warning: "border-amber-500/30 bg-amber-500/[0.07]",
  risk: "border-rose-500/30 bg-rose-500/[0.07]",
  recommendation: "border-sky-500/30 bg-sky-500/[0.07]",
};

const headingClasses: Record<Tone, string> = {
  neutral: "text-slate-100",
  positive: "text-emerald-300",
  warning: "text-amber-300",
  risk: "text-rose-300",
  recommendation: "text-sky-300",
};

function detectTone(title: string): Tone {
  const value = title.toLowerCase();
  if (/риск|опас|критич|дефицит|превыш|проблем|убыт/.test(value)) return "risk";
  if (/вниман|провер|важно|огранич|недостат|осторож/.test(value)) return "warning";
  if (/рекомендац|совет|что сделать|следующ|действ|шаги|план/.test(value)) return "recommendation";
  if (/итог|вывод|положитель|хорош|сильн|успеш/.test(value)) return "positive";
  return "neutral";
}

function metricTone(value: string, start: number, end: number): "positive" | "warning" | "risk" | "neutral" {
  const context = value.slice(Math.max(0, start - 90), Math.min(value.length, end + 55)).toLowerCase();
  if (/внимани|обрат(?:ить|ите) внимание|риск|опасност|критич|превышени|дефицит|проблем|недостаточ|требует проверки/.test(context)) return "warning";
  const income = /доход|заработ|выручк|поступлен|зарплат|прибыл/.test(context);
  const expense = /расход|трат|затрат|покупк|платеж|списан|бюджет/.test(context);
  const increase = /рост|увелич|вырос|больше|выше|повыш|прибав/.test(context);
  const decrease = /сниж|уменьш|сократ|меньше|ниже|падени|сэконом|экономи/.test(context);
  if (income && increase) return "positive";
  if (income && decrease) return "risk";
  if (expense && decrease) return "positive";
  if (expense && increase) return "risk";
  return "neutral";
}

function renderFinancialMetrics(value: string, keyPrefix: string): ReactNode[] {
  const metricPattern = /[+−-]?\s?\d[\d\s\u00a0]*(?:[.,]\d+)?\s?(?:₽|руб(?:\.|лей|ля)?|евро|€|\$|USD|EUR|RUB|%|процент(?:а|ов)?)(?![\p{L}])/giu;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = metricPattern.exec(value)) !== null) {
    if (match.index > lastIndex) nodes.push(value.slice(lastIndex, match.index));
    const tone = metricTone(value, match.index, match.index + match[0].length);
    const color = tone === "positive" ? "text-emerald-300" : tone === "risk" ? "text-rose-300" : tone === "warning" ? "text-amber-300" : "text-slate-100";
    nodes.push(<span key={keyPrefix + "-" + match.index} className={"font-semibold " + color}>{match[0]}</span>);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < value.length) nodes.push(value.slice(lastIndex));
  return nodes;
}

function renderInline(value: string): ReactNode[] {
  const pattern = /(\*\*\*.+?\*\*\*|\*\*.+?\*\*|__.+?__|\x60[^\x60]+\x60|\*[^*]+\*)/g;
  return value.split(pattern).filter(Boolean).map((part, index) => {
    if (part.startsWith("***") && part.endsWith("***")) {
      return <strong key={index} className="font-semibold text-white"><em>{renderFinancialMetrics(part.slice(3, -3), String(index))}</em></strong>;
    }
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index} className="font-semibold text-white">{renderFinancialMetrics(part.slice(2, -2), String(index))}</strong>;
    }
    if (part.startsWith("\x60") && part.endsWith("\x60")) {
      return <code key={index} className="rounded bg-slate-800 px-1.5 py-0.5 text-[0.9em] text-emerald-200">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return renderFinancialMetrics(part, String(index));
  });
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  const flushList = () => {
    if (listItems.length) blocks.push({ type: "list", ordered: listOrdered, items: listItems });
    listItems = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].replace(/\*{1,3}/g, "") });
      continue;
    }

    if (/^(---+|\*\*\*|___+)$/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push({ type: "rule" });
      continue;
    }

    if (line.startsWith("|") && line.endsWith("|")) {
      flushParagraph();
      flushList();
      const rows: string[][] = [];
      while (index < lines.length) {
        const tableLine = lines[index].trim();
        if (!tableLine.startsWith("|") || !tableLine.endsWith("|")) break;
        const cells = tableLine.slice(1, -1).split("|").map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-{3,}:?$/.test(cell))) rows.push(cells);
        index += 1;
      }
      index -= 1;
      if (rows.length) blocks.push({ type: "table", rows });
      continue;
    }

    if (line.startsWith(">")) {
      flushParagraph();
      flushList();
      blocks.push({ type: "quote", text: line.replace(/^>\s?/, "") });
      continue;
    }

    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (listItems.length && listOrdered !== ordered) flushList();
      listOrdered = ordered;
      listItems.push((bullet ?? numbered)![1]);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function renderBlocks(blocks: Block[]) {
  return blocks.map((block, index) => {
    if (block.type === "paragraph") {
      return <p key={index} className="my-2 leading-7 text-slate-200">{renderInline(block.text)}</p>;
    }
    if (block.type === "list") {
      const Tag = block.ordered ? "ol" : "ul";
      return <Tag key={index} className={block.ordered ? "my-3 list-decimal space-y-2 pl-6 marker:text-slate-500" : "my-3 list-disc space-y-2 pl-6 marker:text-emerald-400"}>
        {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1 leading-7 text-slate-200">{renderInline(item)}</li>)}
      </Tag>;
    }
    if (block.type === "quote") {
      return <blockquote key={index} className="my-3 border-l-2 border-emerald-400/60 pl-4 text-slate-300">{renderInline(block.text)}</blockquote>;
    }
    if (block.type === "rule") return <hr key={index} className="my-4 border-slate-700" />;
    if (block.type === "table") {
      return <div key={index} className="my-3 overflow-x-auto rounded-lg border border-slate-700"><table className="w-full border-collapse text-left text-sm">
        {block.rows.map((row, rowIndex) => <tr key={rowIndex} className={rowIndex === 0 ? "bg-slate-800/80 text-slate-100" : "border-t border-slate-700 text-slate-300"}>
          {row.map((cell, cellIndex) => rowIndex === 0
            ? <th key={cellIndex} className="whitespace-nowrap px-3 py-2 font-semibold">{renderInline(cell)}</th>
            : <td key={cellIndex} className="px-3 py-2 align-top">{renderInline(cell)}</td>)}
        </tr>)}
      </table></div>;
    }
    return null;
  });
}

export default function AiResponse({ content }: { content: string }) {
  const blocks = parseBlocks(content);
  const sections: { title?: string; level?: number; tone: Tone; blocks: Block[] }[] = [];
  let current: { title?: string; level?: number; tone: Tone; blocks: Block[] } = { tone: "neutral", blocks: [] };
  for (const block of blocks) {
    if (block.type === "heading") {
      if (current.blocks.length || current.title) sections.push(current);
      current = { title: block.text, level: block.level, tone: detectTone(block.text), blocks: [] };
    } else {
      current.blocks.push(block);
    }
  }
  if (current.blocks.length || current.title) sections.push(current);

  return <div className="space-y-3">
    {sections.map((section, index) => (
      <section key={index} className={section.title ? "rounded-xl border p-3.5 " + toneClasses[section.tone] : ""}>
        {section.title && <h3 className={"mb-2 font-semibold " + (section.level === 1 ? "text-base" : "text-sm") + " " + headingClasses[section.tone]}>{section.title}</h3>}
        {renderBlocks(section.blocks)}
      </section>
    ))}
  </div>;
}
