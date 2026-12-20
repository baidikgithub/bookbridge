from scripts.evaluate import score_field


def test_text_field_tolerates_case_and_punctuation():
    assert score_field("title", "Our Past-I", "OUR PAST I") == "correct"


def test_text_field_accepts_any_listed_answer():
    assert score_field("title", ["Chemistry Part I", "Chemistry"], "Chemistry") == "correct"


def test_misread_title_is_wrong():
    assert score_field("title", "The Love Hypothesis", "the (ove") == "wrong"


def test_empty_expected():
    assert score_field("author", None, None) == "correct"
    assert score_field("author", None, "Christina Lauren") == "false fill"


def test_missed_value():
    assert score_field("subject", "History", None) == "missed"


def test_grades_compare_as_a_pair():
    assert score_field("grades", [12, 12], [12, 12]) == "correct"
    assert score_field("grades", [6, 6], [6, 8]) == "wrong"
