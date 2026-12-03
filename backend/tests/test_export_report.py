"""La declaración de alcance debe verse en el PDF, no solo quedar en el código."""

import datetime
import hashlib
import io
import uuid
from dataclasses import replace

import pytest
from pypdf import PdfReader
from pypdf.generic import DictionaryObject

from app.services.export_manifest import BuiltManifest, CustodyHead, EvidenceFile, build_manifest
from app.services.export_report import STAMP_GUIDE_URL, VERIFIER_URL, render_report
from tests.pdf_accessibility import array, assert_tagged_pages, dictionary, structure


def _manifest(*, anchor: bool = False) -> BuiltManifest:
    case_id = uuid.UUID("01890a5d-ac96-774b-bcce-b302099a8058")
    evidence_id = uuid.UUID("01890a5d-ac96-774b-bcce-b302099a8060")
    export_id = uuid.UUID("01890a5d-ac96-774b-bcce-b302099a8070")
    return build_manifest(
        export_id,
        case_id,
        datetime.datetime(2026, 11, 17, tzinfo=datetime.UTC),
        [
            EvidenceFile(
                id=evidence_id,
                original_filename="archivo.txt",
                sha256=hashlib.sha256(b"abc").digest(),
                size_bytes=3,
                tsa_status="pending",
                tsa_token_present=False,
            )
        ],
        CustodyHead(seq=2, sha256=b"\xaa" * 32, anchor_token_present=anchor),
    )


def test_pdf_explica_alcance_y_estado_real_sin_anclaje() -> None:
    manifest = _manifest()
    content = render_report(manifest)
    assert content.startswith(b"%PDF-")
    assert content == render_report(manifest)
    reader = PdfReader(io.BytesIO(content))
    assert len(reader.pages) == 1
    assert str(reader.root_object["/Lang"]) == "es-CO"
    text = reader.pages[0].extract_text()
    assert "Informe de preservación" in text
    assert "Sellos pendientes: 1" in text
    assert "Anclaje externo de la cabeza: no disponible" in text
    assert manifest.sha256.hex() in text
    assert "no autentica el archivo ni el manifiesto" in text
    assert "ni determina admisibilidad o valor probatorio" in text
    assert "Sin anclaje externo" in text
    assert "https://aletheia.sbs/verificador" in text
    assert "openssl ts -verify" in text
    annotations = reader.pages[0].annotations
    assert annotations is not None
    urls = []
    for reference in annotations:
        annotation = reference.get_object()
        assert isinstance(annotation, DictionaryObject)
        action = annotation["/A"]
        assert isinstance(action, DictionaryObject)
        urls.append(str(action["/URI"]))
    assert urls == [VERIFIER_URL, STAMP_GUIDE_URL]


def test_pdf_indica_anclaje_solo_cuando_el_manifiesto_lo_contiene() -> None:
    text = PdfReader(io.BytesIO(render_report(_manifest(anchor=True)))).pages[0].extract_text()
    assert "Anclaje externo de la cabeza: incluido" in text
    assert "Sin anclaje externo" not in text


def test_pdf_etiqueta_encabezados_lista_y_enlaces_en_orden_de_lectura() -> None:
    reader = PdfReader(io.BytesIO(render_report(_manifest())), strict=True)
    document, parents = structure(reader)
    assert_tagged_pages(reader, parents)
    nodes = [dictionary(node.get_object()) for node in array(document["/K"])]
    assert [str(node["/S"]) for node in nodes if str(node["/S"]) in {"/H1", "/H2", "/L"}] == [
        "/H1",
        "/H2",
        "/H2",
        "/H2",
        "/H2",
        "/L",
    ]
    steps = [dictionary(step.get_object()) for step in array(nodes[-1]["/K"])]
    assert [str(step["/S"]) for step in steps] == ["/LI", "/LI"]
    annotations = reader.pages[0].annotations
    assert annotations is not None
    for step, annotation_ref in zip(steps, annotations, strict=True):
        label, body = (dictionary(node.get_object()) for node in array(step["/K"]))
        assert str(label["/S"]) == "/Lbl"
        assert str(body["/S"]) == "/LBody"
        link = dictionary(array(body["/K"])[-1].get_object())
        assert str(link["/S"]) == "/Link"
        object_ref = dictionary(array(link["/K"])[1])
        assert str(object_ref["/Type"]) == "/OBJR"
        assert object_ref.raw_get("/Obj") == annotation_ref
        annotation = annotation_ref.get_object()
        assert isinstance(annotation, DictionaryObject)
        assert parents[annotation["/StructParent"]] == array(body["/K"])[-1]
        assert annotation["/Contents"] == link["/Alt"]


def test_revision_detecta_etiquetas_fuera_de_orden() -> None:
    reader = PdfReader(io.BytesIO(render_report(_manifest())), strict=True)
    document, parents = structure(reader)
    nodes = array(document["/K"])
    nodes[0], nodes[1] = nodes[1], nodes[0]

    with pytest.raises(AssertionError):
        assert_tagged_pages(reader, parents)


def test_pdf_rechaza_manifiesto_con_huella_incorrecta() -> None:
    with pytest.raises(ValueError, match="huella"):
        render_report(replace(_manifest(), sha256=bytes(32)))
