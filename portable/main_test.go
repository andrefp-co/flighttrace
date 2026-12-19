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
		{"GET", origin + "/", "", 200}, {"GET", origin + "/console.js?v=60", "", 200}, {"GET", origin + "/../main.go", "", 404}, {"GET", "http://example.org/", "", 403}, {"GET", origin + "/", "https://example.org", 403}, {"POST", origin + "/", "", 405},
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

func TestRestrictedLocal(t *testing.T) {
	index, err := assets()
	if err != nil {
		t.Fatal(err)
	}
	local := "http://" + restrictedAddr
	if local == origin {
		t.Fatal("must isolate standard app origin")
	}
	h := localHandler(index, true)
	for _, c := range []struct {
		method, url, src, site, mode, dest, worker string
		code                                       int
	}{
		{"GET", local + "/hub.html", "", "none", "navigate", "document", "", 200},
		{"GET", local + "/console-worker.js", local, "same-origin", "same-origin", "worker", "", 200},
		{"HEAD", local + "/", "", "", "", "", "", 200},
		{"GET", origin + "/", "", "", "", "", "", 403},
		{"GET", local + "/", origin, "", "", "", "", 403},
		{"GET", local + "/", "null", "", "", "", "", 403},
		{"GET", local + "/", "", "same-site", "navigate", "document", "", 403},
		{"GET", local + "/", "", "cross-site", "navigate", "document", "", 403},
		{"GET", local + "/desktop-worker.js?v=123", "", "same-origin", "", "", "", 403},
		{"GET", local + "/console.js", "", "same-origin", "", "serviceworker", "", 403},
		{"GET", local + "/console.js", "", "same-origin", "", "", "script", 403},
		{"POST", local + "/", "", "same-origin", "", "", "", 405},
		{"GET", local + "/api/session", "", "same-origin", "", "", "", 404},
	} {
		r := httptest.NewRequest(c.method, c.url, nil)
		r.Header.Set("Origin", c.src)
		r.Header.Set("Sec-Fetch-Site", c.site)
		r.Header.Set("Sec-Fetch-Mode", c.mode)
		r.Header.Set("Sec-Fetch-Dest", c.dest)
		r.Header.Set("Service-Worker", c.worker)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != c.code {
			t.Fatal(c, w.Code)
		}
		if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-DNS-Prefetch-Control") != "off" {
			t.Fatal("Incorrect restricted cache or DNS settings", c)
		}
		policy := "; " + w.Header().Get("Content-Security-Policy") + ";"
		for _, directive := range []string{"default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-src 'none'", "worker-src 'self'", "form-action 'none'", "frame-ancestors 'none'"} {
			if !strings.Contains(policy, "; "+directive+";") {
				t.Fatal(c, directive, policy)
			}
		}
	}
	r := httptest.NewRequest("GET", origin+"/desktop-worker.js", nil)
	w := httptest.NewRecorder()
	serve(index).ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-cache" {
		t.Fatal("default app behavior changed")
	}
}
