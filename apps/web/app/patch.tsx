"use client";
import { Fragment, useState } from "react";

type Line = {
  text: string;
  before?: number;
  after?: number;
  kind: "remove" | "add" | "context" | "header";
};
export function parsePatch(diff: string) {
  const files: { name: string; lines: Line[] }[] = [];
  let before = 0,
    after = 0,
    remainingOld = 0,
    remainingNew = 0;
  for (const text of diff.split("\n")) {
    if (!remainingOld && !remainingNew && text.startsWith("--- "))
      files.push({ name: text.slice(4).replace(/^a\//, ""), lines: [] });
    if (!files.length) files.push({ name: "Recorded patch", lines: [] });
    const file = files.at(-1)!;
    const header = text.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    const line: Line = { text, kind: "header" };
    if (header) {
      before = Number(header[1]);
      after = Number(header[3]);
      remainingOld = Number(header[2] ?? 1);
      remainingNew = Number(header[4] ?? 1);
    } else if ((remainingOld || remainingNew) && /^[ +\-]/.test(text)) {
      line.kind =
        text[0] === "-" ? "remove" : text[0] === "+" ? "add" : "context";
      if (line.kind !== "add") {
        line.before = before++;
        remainingOld--;
      }
      if (line.kind !== "remove") {
        line.after = after++;
        remainingNew--;
      }
    } else if (text.startsWith("+++ "))
      file.name = text.slice(4).replace(/^b\//, "");
    file.lines.push(line);
  }
  return files;
}
function Highlight({ line }: { line: Line }) {
  if (line.kind === "header")
    return <span className="text-muted">{line.text}</span>;
  const tokens = line.text
    .slice(1)
    .split(
      /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#.*$|\b(?:if|for|def|else|and|or|in|not|return|False|True|None|class|import|from|\d+)\b)/g,
    );
  return (
    <>
      {line.text[0]}
      {tokens.map((text, index) =>
        index % 2 ? (
          <span
            key={index}
            className={
              text.startsWith("#")
                ? "text-muted"
                : /^['"]/.test(text)
                  ? "literal"
                  : "keyword"
            }
          >
            {text}
          </span>
        ) : (
          <Fragment key={index}>{text}</Fragment>
        ),
      )}
    </>
  );
}

export function Patch({ diff }: { diff: string }) {
  const files = parsePatch(diff);
  const [index, select] = useState(0);
  const current = files[index] ?? files[0];
  return (
    <div className="patch">
      <label className="flex flex-wrap items-center justify-between gap-2">
        Changed file
        <select
          className="font-mono"
          value={index}
          onChange={(event) => select(Number(event.target.value))}
        >
          {files.map(({ name }, i) => (
            <option key={i} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div
        aria-label={"Unified patch for " + current.name}
        tabIndex={0}
        role="region"
        key={current.name}
        className="codeScroll"
      >
        <table>
          <caption className="sr-only">
            Original and candidate line numbers with all patch lines
          </caption>
          <thead>
            <tr>
              <th scope="col">Old</th>
              <th scope="col">New</th>
              <th scope="col">Unified diff</th>
            </tr>
          </thead>
          <tbody>
            {current.lines.map((line, i) => (
              <tr key={i} className={line.kind}>
                <td>{line.before}</td>
                <td>{line.after}</td>
                <td>
                  <code>
                    <Highlight line={line} />
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Raw patch · all files</summary>
        <pre tabIndex={0}>{diff}</pre>
      </details>
    </div>
  );
}
