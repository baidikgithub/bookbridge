from ocr.merge import merge_lines
from ocr.models import Line


def L(text, left, top, width, height, confidence=90.0, source="gray"):
    return Line(text=text, confidence=confidence, height=height, left=left, top=top,
                width=width, box_height=height, source=source)


def test_same_spot_keeps_most_confident_reading():
    gray = [L("the (ove", 100, 150, 600, 240, confidence=63)]
    red = [L("the Love", 105, 155, 590, 235, confidence=80, source="red")]
    merged = merge_lines([gray, red])
    assert [l.text for l in merged] == ["the Love"]


def test_line_only_one_channel_can_read_is_kept():
    gray = [L("Hypothesis", 50, 480, 900, 178)]
    blue = [L("HAZELWOOD", 300, 1760, 900, 67, source="blue")]
    merged = merge_lines([gray, blue])
    assert [l.text for l in merged] == ["Hypothesis", "HAZELWOOD"]


def test_reading_with_more_words_beats_one_that_dropped_a_word():
    gray = [L("Contemporary romance's unicorn", 20, 50, 900, 28, confidence=89)]
    red = [L("Contemporary unicorn", 20, 50, 900, 28, confidence=92, source="red")]
    assert merge_lines([gray, red])[0].text == "Contemporary romance's unicorn"


def test_result_is_in_reading_order():
    lines = [L("bottom", 0, 900, 100, 20), L("top", 0, 10, 100, 20), L("middle", 0, 400, 100, 20)]
    assert [l.text for l in merge_lines([lines])] == ["top", "middle", "bottom"]
