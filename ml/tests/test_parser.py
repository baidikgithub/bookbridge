from ocr.models import Line
from ocr.parser import find_author, find_grades, find_isbn, find_subject, find_title, parse


def L(text: str, height: float = 20, confidence: float = 90) -> Line:
    return Line(text=text, confidence=confidence, height=height)


class TestIsbn:
    def test_isbn13_with_hyphens(self):
        assert find_isbn("ISBN 978-0-306-40615-7") == "9780306406157"

    def test_isbn10_with_x_check_digit(self):
        assert find_isbn("ISBN: 0-8044-2957-X") == "080442957X"

    def test_prefers_isbn13(self):
        assert find_isbn("0-306-40615-2 and 978-0-306-40615-7") == "9780306406157"

    def test_rejects_bad_checksum(self):
        assert find_isbn("ISBN 978-0-306-40615-8") is None


class TestGrades:
    def test_single_class(self):
        assert find_grades("Mathematics for Class 5") == (5, 5)

    def test_roman_numeral(self):
        assert find_grades("Science - Grade VII") == (7, 7)

    def test_range(self):
        assert find_grades("For Classes 6-8") == (6, 8)

    def test_out_of_range_ignored(self):
        assert find_grades("Class 15") == (None, None)

    def test_none(self):
        assert find_grades("A Story Book") == (None, None)


class TestSubject:
    def test_maths(self):
        assert find_subject("NEW MATHS MAGIC") == "Mathematics"

    def test_computer_science_beats_science(self):
        assert find_subject("Computer Science Today") == "Computer Science"

    def test_none(self):
        assert find_subject("The Jungle Book") is None


class TestAuthorAndTitle:
    def test_author_with_by(self):
        assert find_author([L("THE JUNGLE BOOK"), L("by RUDYARD KIPLING")]) == "Rudyard Kipling"

    def test_title_is_tallest_line(self):
        lines = [L("NCERT", 15), L("Honeysuckle", 60), L("Textbook in English for Class VI", 18)]
        assert find_title(lines) == "Honeysuckle"

    def test_title_wraps_onto_two_lines(self):
        lines = [L("THE WIND IN", 50), L("THE WILLOWS", 48), L("by Kenneth Grahame", 20)]
        assert find_title(lines) == "The Wind In The Willows"


def test_parse_full_cover():
    lines = [
        L("NCERT", 14),
        L("MATHEMATICS", 55),
        L("Textbook for Class VIII", 20),
        L("ISBN 978-0-306-40615-7", 10),
    ]
    fields = parse(lines)
    assert fields.title == "Mathematics"
    assert fields.subject == "Mathematics"
    assert (fields.grade_from, fields.grade_to) == (8, 8)
    assert fields.isbn == "9780306406157"
    assert fields.author is None
