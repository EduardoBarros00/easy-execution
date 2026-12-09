import test from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../../src/lib/report-csv.ts";
import { containsSensitiveText, safeText } from "../../src/lib/labprot-assistant-privacy.ts";

test("CSV neutralizes formulas, whitespace, controls and fullwidth prefixes", () => {
  for (const value of ["=1+1", "+SUM(A1:A2)", "-A1", "@SUM(A1)", "  =1+1", "\n=1+1", "\ttexto", "\uFEFF=1+1", "\u200B=1+1", "＝1+1"]) {
    assert.ok(csvCell(value).startsWith("\"'"), "expected neutralized spreadsheet prefix");
  }
});
test("CSV preserves decimal numbers, ordinary names, commas and quotes", () => {
  assert.equal(csvCell("-123.45"), '"-123.45"');
  assert.equal(csvCell("123.45"), '"123.45"');
  assert.equal(csvCell('Nome, "exemplo"'), '"Nome, ""exemplo"""');
  assert.equal(csvCell(""), '""');
  assert.equal(csvCell("Prótese total superior"), '"Prótese total superior"');
});
test("AI precautionary filter rejects selected fictional sensitive patterns", () => {
  for (const value of ["paciente@example.invalid", "CPF: 12345678900", "senha: ficticia", "Paciente João Teste", "01/01/1990"]) {
    assert.equal(containsSensitiveText(value), true);
  }
});
test("AI accepts operational questions and strips selected control characters", () => {
  for (const value of ["Como cadastrar um paciente?", "Como atualizar a produção?", "Onde fica a agenda?"]) {
    assert.equal(containsSensitiveText(value), false);
  }
  assert.equal(safeText("  Olá\u0000!  "), "Olá!");
});

test("AI detects identifiers with invisible characters and fullwidth digits", () => {
  for (const value of ["ＣＰＦ：１２３４５６７８９００", "paciente@exa\u200bmple.invalid", "se\u0000nha: ficticia", "C\u200bPF: 12345678900"]) {
    assert.equal(containsSensitiveText(value), true);
  }
});
