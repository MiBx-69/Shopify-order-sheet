import ExcelJS from "exceljs";

// Soft tints for a whole row, strong tints for the discount cells.
export const FILL = {
  customRow: "FFFFF9DB",
  customCell: "FFFFE066",
  realRow: "FFFFE4E6",
  realCell: "FFFF9AA2",
} as const;

export function solid(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

export function styleHeader(ws: ExcelJS.Worksheet) {
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = solid("FF1F2937");
  head.alignment = { vertical: "middle" };
  head.height = 20;
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

export async function toBuffer(wb: ExcelJS.Workbook): Promise<Blob> {
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf as ArrayBuffer]);
}

export { ExcelJS };
