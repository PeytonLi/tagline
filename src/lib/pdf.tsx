/* eslint-disable jsx-a11y/alt-text -- react-pdf Image has no alt */
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { rate, usd, type PricedLine, type Totals } from "./pricing";

export type CorPdfData = {
  number: string;
  date: string;
  company: string;
  project: string;
  contractNo: string | null;
  gc: string;
  gcPm: string | null;
  foreman: string | null;
  summary: string;
  note?: string | null; // reply to the GC on a revision
  location: string | null;
  authorizedBy: string | null;
  lines: PricedLine[];
  totals: Totals;
  markupPct: number;
  opPct: number;
  transcript: string;
  signedBy: string | null;
  signedAt: string | null;
  signature: string | null; // data URL
  photos: { dataUrl: string; caption: string | null }[];
};

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9.5, fontFamily: "Helvetica", color: "#1c1917" },
  h1: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  muted: { color: "#78716c" },
  row: { flexDirection: "row" },
  box: { border: "1pt solid #d6d3d1", padding: 8, marginTop: 10 },
  th: { fontFamily: "Helvetica-Bold", backgroundColor: "#f5f5f4", padding: 4 },
  td: { padding: 4, borderBottom: "0.5pt solid #e7e5e4" },
  right: { textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
});

const col = [3.2, 1.6, 1.4, 1.2] as const;

function CorDoc(d: CorPdfData) {
  const qtyText = (l: PricedLine) =>
    l.kind === "labor" ? `${l.qty} × (${l.hours_st} ST${l.hours_ot ? ` + ${l.hours_ot} OT` : ""}) hr` : `${l.qty} ${l.unit}`;
  const rateText = (l: PricedLine) =>
    l.rate_st === null ? "—" : l.kind === "labor" ? `${rate(l.rate_st)}/${rate(l.rate_ot)}` : `${rate(l.rate_st)}/${l.unit}`;
  return (
    <Document title={`Change Order Request ${d.number}`}>
      <Page size="LETTER" style={s.page}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <View>
            <Text style={s.h1}>Change Order Request {d.number}</Text>
            <Text style={s.muted}>{d.company} to {d.gc}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text>{d.date}</Text>
            <Text style={s.muted}>Contract {d.contractNo ?? "—"}</Text>
          </View>
        </View>

        <View style={s.box}>
          <Text style={s.bold}>Project: {d.project}</Text>
          {d.location ? <Text>Location: {d.location}</Text> : null}
          {d.authorizedBy ? <Text>Directed by: {d.authorizedBy}</Text> : null}
          <Text>Foreman: {d.foreman ?? "—"}</Text>
          <Text style={{ marginTop: 6 }}>{d.summary}</Text>
        </View>
        {d.note ? (
          <View style={[s.box, { backgroundColor: "#f5efe3" }]}>
            <Text style={s.bold}>Revision note</Text>
            <Text style={{ marginTop: 4 }}>{d.note}</Text>
          </View>
        ) : null}

        <View style={{ marginTop: 12 }}>
          <View style={s.row}>
            {["Item", "Quantity", "Rate (ST/OT)", "Amount"].map((h, i) => (
              <Text key={h} style={[s.th, { flex: col[i] }, i === 3 ? s.right : {}]}>{h}</Text>
            ))}
          </View>
          {d.lines.map((l) => (
            <View key={l.id} style={s.row} wrap={false}>
              <View style={[s.td, { flex: col[0] }]}>
                <Text>{l.description}{l.code ? ` (${l.code})` : ""}</Text>
                <Text style={[s.muted, { fontSize: 7.5 }]}>“{l.source_quote}”</Text>
              </View>
              <Text style={[s.td, { flex: col[1] }]}>{qtyText(l)}</Text>
              <Text style={[s.td, { flex: col[2] }]}>{rateText(l)}</Text>
              <Text style={[s.td, s.right, { flex: col[3] }]}>{usd(l.total_cents)}</Text>
            </View>
          ))}
          {[
            ["Labor", d.totals.labor_cents],
            ["Materials", d.totals.material_cents],
            [`Material markup (${d.markupPct}%)`, d.totals.markup_cents],
            ["Equipment", d.totals.equipment_cents],
            [`Overhead & profit (${d.opPct}%)`, d.totals.overhead_profit_cents],
          ].map(([k, v]) => (
            <View key={k as string} style={s.row}>
              <Text style={{ flex: 6.2, textAlign: "right", padding: 3 }}>{k}</Text>
              <Text style={{ flex: 1.2, textAlign: "right", padding: 3 }}>{usd(v as number)}</Text>
            </View>
          ))}
          <View style={[s.row, { borderTop: "1pt solid #1c1917" }]}>
            <Text style={[s.bold, { flex: 6.2, textAlign: "right", padding: 4, fontSize: 11 }]}>Total requested</Text>
            <Text style={[s.bold, { flex: 1.2, textAlign: "right", padding: 4, fontSize: 11 }]}>{usd(d.totals.total_cents)}</Text>
          </View>
        </View>

        <View style={s.box} wrap={false}>
          <Text style={s.bold}>Field T&M tag acknowledgement</Text>
          {d.signature ? <Image src={d.signature} style={{ height: 50, width: 160, marginTop: 4 }} /> : null}
          <Text>{d.signedBy ? `Signed by ${d.signedBy} on ${d.signedAt}` : "Not signed in the field"}</Text>
        </View>

        <View style={s.box}>
          <Text style={s.bold}>Backup: foreman&apos;s field note (transcribed)</Text>
          <Text style={[s.muted, { marginTop: 4 }]}>{d.transcript}</Text>
        </View>
      </Page>
      {d.photos.length ? (
        <Page size="LETTER" style={s.page}>
          <Text style={s.h1}>Photo backup</Text>
          <View style={[s.row, { flexWrap: "wrap", marginTop: 10 }]}>
            {d.photos.map((p, i) => (
              <View key={i} style={{ width: "50%", padding: 4 }} wrap={false}>
                <Image src={p.dataUrl} style={{ width: "100%", maxHeight: 220, objectFit: "contain" }} />
                <Text style={[s.muted, { fontSize: 8, marginTop: 2 }]}>{p.caption ?? ""}</Text>
              </View>
            ))}
          </View>
        </Page>
      ) : null}
    </Document>
  );
}

export function renderCorPdf(d: CorPdfData) {
  return renderToBuffer(CorDoc(d));
}
