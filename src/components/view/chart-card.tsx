import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface TableView {
  head: string[];
  rows: Array<Array<string | number>>;
}

/** A chart + its table view (screen-reader and keyboard friendly, and the "show me the numbers" path). */
export function ChartCard({
  title,
  description,
  table,
  tableLabel,
  children,
}: {
  title: string;
  description?: string;
  table: TableView;
  tableLabel: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {children}
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer text-xs">{tableLabel}</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted text-left">
                <tr>
                  {table.head.map((h, i) => (
                    <th key={h} className={`p-1.5 font-medium ${i > 0 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t">
                    {r.map((c, j) => (
                      <td key={j} className={`p-1.5 ${j > 0 ? "text-right" : ""}`}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
