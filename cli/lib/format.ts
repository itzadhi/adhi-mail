// CLI Terminal Formatting and Coloring Utilities

export const colors = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
  gray: "\x1b[90m",
};

export function c(text: string, color: keyof typeof colors): string {
  return `${colors[color]}${text}${colors.reset}`;
}

export function printTable(headers: string[], rows: (string | number)[][]): void {
  const colWidths = headers.map((h, i) => {
    let max = h.length;
    for (const row of rows) {
      const cell = String(row[i] ?? "");
      if (cell.length > max) max = cell.length;
    }
    return Math.min(max, 40); // Cap width
  });

  const headerLine = headers.map((h, i) => h.padEnd(colWidths[i])).join("  ");
  const sepLine = colWidths.map((w) => "─".repeat(w)).join("  ");

  console.log(c(headerLine, "bold"));
  console.log(c(sepLine, "gray"));

  for (const row of rows) {
    const line = row.map((cell, i) => {
      const str = String(cell ?? "");
      return str.length > colWidths[i] ? str.slice(0, colWidths[i] - 1) + "…" : str.padEnd(colWidths[i]);
    }).join("  ");
    console.log(line);
  }
}

export function output(data: unknown, isJson: boolean): void {
  if (isJson) {
    console.log(JSON.stringify(data, null, 2));
  } else if (typeof data === "string") {
    console.log(data);
  } else {
    console.dir(data, { depth: null, colors: true });
  }
}
