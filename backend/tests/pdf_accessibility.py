"""Comprobaciones del árbol de lectura en los PDF generados."""

from pypdf import PdfReader
from pypdf.generic import ArrayObject, BooleanObject, DictionaryObject


def dictionary(value: object) -> DictionaryObject:
    assert isinstance(value, DictionaryObject)
    return value


def array(value: object) -> ArrayObject:
    assert isinstance(value, ArrayObject)
    return value


def structure(reader: PdfReader) -> tuple[DictionaryObject, dict[object, object]]:
    root = reader.root_object
    mark = dictionary(root["/MarkInfo"])["/Marked"]
    assert isinstance(mark, BooleanObject)
    assert mark.value is True
    tree = dictionary(root["/StructTreeRoot"])
    document = dictionary(tree["/K"])
    assert str(document["/S"]) == "/Document"
    entries = array(dictionary(tree["/ParentTree"])["/Nums"])
    return document, dict(zip(entries[::2], entries[1::2], strict=True))


def assert_tagged_pages(reader: PdfReader, parents: dict[object, object]) -> None:
    document, _ = structure(reader)
    reading_order = []

    def visit(node: DictionaryObject) -> None:
        children = node.get("/K")
        if isinstance(children, int):
            reading_order.append((node.raw_get("/Pg"), children))
        elif isinstance(children, ArrayObject):
            for child in children:
                if isinstance(child, int):
                    reading_order.append((node.raw_get("/Pg"), child))
                else:
                    element = dictionary(child.get_object())
                    if element.get("/Type") == "/StructElem":
                        assert element.raw_get("/P").get_object() == node
                        visit(element)

    visit(document)
    page_order = []
    for page in reader.pages:
        assert str(page["/Tabs"]) == "/S"
        markers = array(parents[page["/StructParents"]])
        stream = page.get_contents()
        assert stream is not None
        seen = []
        active = None
        for args, operator in stream.operations:
            if operator == b"BDC":
                assert active is None
                active = str(args[0])
                mcid = args[1]["/MCID"]
                seen.append(mcid)
                page_order.append((page.indirect_reference, mcid))
                owner = dictionary(markers[mcid].get_object())
                assert str(owner["/S"]) == active
                assert owner.raw_get("/Pg") == page.indirect_reference
            elif operator == b"BMC":
                assert active is None
                assert args == ["/Artifact"]
                active = "/Artifact"
            elif operator == b"EMC":
                assert active is not None
                active = None
            elif operator in {b"Tj", b"TJ", b"'", b'"', b"Do", b"S", b"f", b"B", b"B*", b"f*"}:
                assert active is not None
        assert active is None
        assert seen == list(range(len(markers)))
    assert reading_order == page_order
