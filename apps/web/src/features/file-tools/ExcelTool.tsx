'use client';

import { formatSize, plural } from './messages';
import type { ExcelChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import { Checkbox, DoneCard, Group, Lines, StartCard } from './ui';

export const EXCEL_DEFAULTS: ExcelChoices = { charts: false };

export function ExcelTool() {
  return (
    <SingleFileTool<ExcelChoices>
      testId="tables-tool"
      initialOptions={EXCEL_DEFAULTS}
      toJob={(file, options) => ({ tool: 'tables', file, options })}
      busyLabel="Reading the tables..."
      doneStatus="Tables read. Your result is ready."
      privacy="Your file never leaves your device - the tables are read right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <StartCard
          file={file}
          facts={
            info
              ? `${plural(info.slides, 'slide')} · ${formatSize(file.size)}`
              : formatSize(file.size)
          }
          heading="Save every table as an Excel sheet"
          startLabel="Convert tables to Excel"
          start={start}
          reset={reset}
          testId="tables-options"
          more={
            <Checkbox
              label="Also include the data behind charts"
              hint="One more sheet for each chart, with its categories and values."
              checked={options.charts}
              onChange={(charts) => setOptions({ ...options, charts })}
            />
          }
        />
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'tables') return null;
        const r = result.summary.report;
        if (r.tables.length === 0)
          return (
            <DoneCard
              title="No tables found"
              download={null}
              label=""
              onReset={reset}
              resetLabel="Try another deck"
            >
              This deck has no tables{r.emptyTables ? ' with any text in them' : ''}, so there is
              nothing to put in a spreadsheet. Tables are the grids you add with Insert, Table in
              PowerPoint. A table that is a picture cannot be read.
            </DoneCard>
          );
        const sheets = r.tables.filter((t) => t.kind === 'table').length;
        const charts = r.tables.length - sheets;
        const numbers = r.tables.reduce((n, t) => n + t.numbers, 0);
        return (
          <DoneCard
            title="Your Excel file is ready"
            download={download}
            label="Download .xlsx"
            files={result.files}
            onReset={reset}
            resetLabel="Convert another deck"
            details={
              <Group title="Sheets" count={r.tables.length} testId="group-sheets">
                <Lines
                  items={[
                    ...r.tables.map(
                      (t) =>
                        `${t.sheet}: ${plural(t.rows, 'row')} and ${plural(t.cols, 'column')}${t.merged ? `, ${plural(t.merged, 'merged range')} kept` : ''}`,
                    ),
                    ...r.notes,
                  ]}
                  empty="No sheets."
                />
              </Group>
            }
          >
            {[
              plural(sheets, 'table'),
              charts ? plural(charts, 'chart') : null,
              `${numbers.toLocaleString('en-US')} ${numbers === 1 ? 'number' : 'numbers'} stored as numbers`,
            ]
              .filter(Boolean)
              .join(' · ')}
            . The first row is bold and stays in view.
          </DoneCard>
        );
      }}
    />
  );
}
