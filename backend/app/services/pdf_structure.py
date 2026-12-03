"""Estructura de lectura para documentos dibujados con ReportLab."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Literal, cast

from reportlab.pdfbase.pdfdoc import (
    PDFArray,
    PDFDictionary,
    PDFDocument,
    PDFName,
    PDFObjectReference,
    PDFPage,
    PDFString,
    PDFtrue,
)
from reportlab.pdfgen.canvas import Canvas


class PDFStructure:
    """Relaciona etiquetas, contenido de cada página y enlaces en el árbol del PDF."""

    def __init__(self, pdf: Canvas) -> None:
        self.pdf = pdf
        # ReportLab no expone el catálogo ni las referencias de página en Canvas.
        self._doc = cast(PDFDocument, pdf._doc)  # type: ignore[attr-defined]
        self._root = PDFDictionary({"Type": PDFName("StructTreeRoot")})
        self._root_ref = self._reference(self._root)
        self._document = PDFDictionary(
            {"Type": PDFName("StructElem"), "S": PDFName("Document"), "P": self._root_ref}
        )
        self._parent = self._reference(self._document)
        self._children: list[PDFObjectReference] = []
        self._root["K"] = self._parent
        self._parents: list[PDFArray | PDFObjectReference] = []
        self._page_parents: list[PDFObjectReference] = []
        self._page_key = self._open_page()
        pdf.setPageCallBack(self._close_page)

    def _reference(self, data: PDFDictionary) -> PDFObjectReference:
        return cast(PDFObjectReference, self._doc.Reference(data))  # type: ignore[no-untyped-call]

    def _open_page(self) -> int:
        self._page_parents = []
        key = len(self._parents)
        self._parents.append(PDFArray([]))
        return key

    def _close_page(self, number: int) -> None:
        page = cast(PDFPage, self._doc.idToObject[f"Page{number}"])
        page.__NoDefault__ = [*page.__NoDefault__, "StructParents", "Tabs"]
        page.StructParents = self._page_key  # type: ignore[attr-defined]
        page.Tabs = PDFName("S")  # type: ignore[attr-defined]
        self._parents[self._page_key] = PDFArray(self._page_parents)
        self._page_key = self._open_page()

    def _new_element(self, tag: str) -> tuple[PDFDictionary, PDFObjectReference]:
        data = PDFDictionary({"Type": PDFName("StructElem"), "S": PDFName(tag), "P": self._parent})
        ref = self._reference(data)
        self._children.append(ref)
        return data, ref

    @contextmanager
    def group(self, tag: str) -> Iterator[None]:
        """Agrupa elementos en el orden en que aparecen en la lectura."""
        data, ref = self._new_element(tag)
        parent, children = self._parent, self._children
        self._parent, self._children = ref, []
        try:
            yield
        finally:
            data["K"] = PDFArray(self._children)
            self._parent, self._children = parent, children

    @contextmanager
    def _span(self, tag: str) -> Iterator[tuple[PDFDictionary, PDFObjectReference, int]]:
        data, ref = self._new_element(tag)
        mcid = len(self._page_parents)
        self._page_parents.append(ref)
        data["Pg"] = self._doc.thisPageRef()
        data["K"] = mcid
        self.pdf.addLiteral(f"{PDFName(tag)} <</MCID {mcid}>> BDC")
        try:
            yield data, ref, mcid
        finally:
            self.pdf.addLiteral("EMC")

    @contextmanager
    def text(self, tag: str, *, scope: Literal["Column", "Row"] | None = None) -> Iterator[None]:
        with self._span(tag) as (data, _, _):
            if scope is not None:
                data["A"] = PDFDictionary({"O": PDFName("Table"), "Scope": PDFName(scope)})
            yield

    @contextmanager
    def artifact(self) -> Iterator[None]:
        self.pdf.addLiteral("/Artifact BMC")
        try:
            yield
        finally:
            self.pdf.addLiteral("EMC")

    @contextmanager
    def link(self, url: str, label: str, rect: tuple[float, float, float, float]) -> Iterator[None]:
        with self._span("Link") as (data, ref, mcid):
            key = len(self._parents)
            self._parents.append(ref)
            self.pdf.linkURL(url, rect, StructParent=key, Contents=PDFString(label))
            annotation = self.pdf._annotationrefs[-1]  # type: ignore[attr-defined]
            object_ref = PDFDictionary(
                {"Type": PDFName("OBJR"), "Obj": annotation, "Pg": self._doc.thisPageRef()}
            )
            data["Alt"] = PDFString(label)
            data["K"] = PDFArray([mcid, object_ref])
            yield

    def finish(self) -> None:
        """Completa el catálogo después de cerrar la última página."""
        self._document["K"] = PDFArray(self._children)
        numbers = [
            entry for key, parent in enumerate(self._parents[:-1]) for entry in (key, parent)
        ]
        self._root["ParentTree"] = self._reference(PDFDictionary({"Nums": PDFArray(numbers)}))
        self._root["ParentTreeNextKey"] = len(self._parents) - 1
        self._doc.Catalog.StructTreeRoot = self._root_ref  # type: ignore[attr-defined]
        self._doc.Catalog.MarkInfo = PDFDictionary({"Marked": PDFtrue})  # type: ignore[attr-defined]
