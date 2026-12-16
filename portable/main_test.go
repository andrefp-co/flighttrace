package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestServer(t *testing.T) {
	index, err := assets()
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		method, url, source string
		status              int
	}{
		{"GET", origin + "/", "", 200}, {"GET", origin + "/console.js?v=58", "", 200}, {"GET", origin + "/../main.go", "", 404}, {"GET", "http://example.org/", "", 403}, {"GET", origin + "/", "https://example.org", 403}, {"POST", origin + "/", "", 405},
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(c.method, c.url, nil)
		r.Header.Set("Origin", c.source)
		serve(index).ServeHTTP(w, r)
		if w.Code != c.status {
			t.Fatal(c, w.Code)
		}
	}
}
func TestMissing(t *testing.T) {
	for _, bad := range []string{"x,y\n", "x,y\nNaN,1", "x,y\n2,Inf", "x,y\n1,missing"} {
		if compare(strings.NewReader(bad), "x", "y") == nil {
			t.Fatal(bad)
		}
	}
}
func TestBrowserBoundary(t *testing.T) {
	index, err := assets()
	if err != nil {
		t.Fatal(err)
	}
	for _, site := range []string{"same-origin", "same-site", "cross-site"} {
		r := httptest.NewRequest("GET", origin+"/", nil)
		r.Header.Set("Sec-Fetch-Site", site)
		w := httptest.NewRecorder()
		serve(index).ServeHTTP(w, r)
		if (site == "same-origin") != (w.Code == 200) {
			t.Fatal(site, w.Code)
		}
		for _, key := range []string{"Permissions-Policy", "Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options"} {
			if w.Header().Get(key) == "" {
				t.Fatal(key)
			}
		}
	}
}
