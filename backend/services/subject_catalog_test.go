package services

import "testing"

func TestValidateSubjectCatalog(t *testing.T) {
	valid := []SubjectCatalogItem{{ID: "pai", Name: "Pendidikan Agama", Code: "PAI", Active: true}, {ID: "fikih", Name: "Fikih", Code: "FIK", ParentID: "pai"}}
	if err := ValidateSubjectCatalog(valid); err != nil {
		t.Fatal(err)
	}
	tests := [][]SubjectCatalogItem{
		{{ID: "pai", Name: "Pendidikan Agama", Code: "PAI", Active: true}, {ID: "fikih", Name: "Fikih", Code: "FIK", ParentID: "pai", Active: true}},
		{{ID: "pai", Name: "Pendidikan Agama", Code: "PAI"}, {ID: "lain", Name: "Lain", Code: "pai"}},
		{{ID: "fikih", Name: "Fikih", Code: "FIK", ParentID: "missing"}},
	}
	for _, input := range tests {
		if err := ValidateSubjectCatalog(input); err == nil {
			t.Fatalf("invalid catalog accepted: %+v", input)
		}
	}
}
