// FlightTrace desktop launcher. No native commands or filesystem are exposed to the browser.
package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"runtime"
	"strconv"
	"strings"
	"time"
)

//go:embed web.zip
var archive []byte

const addr = "127.0.0.1:17441"
const origin = "http://" + addr

func assets() (map[string]*zip.File, error) {
	z, e := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if e != nil {
		return nil, e
	}
	index := map[string]*zip.File{}
	for _, f := range z.File {
		index["/"+f.Name] = f
	}
	for _, p := range []string{"/index.html", "/console.js", "/dynamics.js", "/console-core.js", "/station.js", "/kernel.js"} {
		if index[p] == nil {
			return nil, fmt.Errorf("missing %s", p)
		}
	}
	return index, nil
}

func serve(index map[string]*zip.File) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'")
		site := r.Header.Get("Sec-Fetch-Site")
		if (site != "" && site != "same-origin" && site != "none" && r.Header.Get("Sec-Fetch-Mode") != "navigate") || r.Host != addr || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != origin) {
			http.Error(w, "Local access only", 403)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			http.Error(w, "Read only", 405)
			return
		}
		name := r.URL.Path
		if name == "/" {
			name = "/index.html"
		}
		f := index[name]
		if f == nil {
			http.NotFound(w, r)
			return
		}
		body, err := f.Open()
		if err != nil {
			http.Error(w, "Asset unavailable", 500)
			return
		}
		defer body.Close()
		m := mime.TypeByExtension(path.Ext(name))
		switch path.Ext(name) {
		case ".mjs", ".js":
			m = "text/javascript"
		case ".webmanifest":
			m = "application/manifest+json"
		case ".wasm":
			m = "application/wasm"
		case ".svg":
			m = "image/svg+xml"
		case ".woff2":
			m = "font/woff2"
		case ".gz":
			m = "application/octet-stream"
		}
		if m == "" {
			m = "application/octet-stream"
		}
		w.Header().Set("Content-Type", m)
		w.Header().Set("Content-Length", strconv.FormatUint(f.UncompressedSize64, 10))
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		if r.Method == "GET" {
			io.Copy(w, body)
		}
	})
}

// Streaming residual statistics for aligned recorded and predicted samples.
func compare(in io.Reader, measured, predicted string) error {
	reader := csv.NewReader(in)
	h, e := reader.Read()
	if e != nil {
		return e
	}
	col := func(s string) int {
		for i, k := range h {
			if strings.TrimSpace(k) == s {
				return i
			}
		}
		return -1
	}
	a, b := col(measured), col(predicted)
	if a < 0 || b < 0 || a == b {
		return errors.New("choose two different column headers in the CSV")
	}
	n := 0
	var avg, mae, rms, peak float64
	for {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}
		x, ex := strconv.ParseFloat(row[a], 64)
		y, ey := strconv.ParseFloat(row[b], 64)
		d := x - y
		if ex != nil || ey != nil || math.IsInf(d, 0) || math.IsNaN(d) {
			return fmt.Errorf("invalid pair in record %d", n+1)
		}
		n++
		avg += (d - avg) / float64(n)
		mae += (math.Abs(d) - mae) / float64(n)
		rms = math.Hypot(rms, d)
		peak = math.Max(peak, math.Abs(d))
	}
	if n == 0 {
		return errors.New("no data rows")
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"samples": n, "measured": measured, "predicted": predicted, "bias": avg, "mae": mae, "rmse": rms / math.Sqrt(float64(n)), "peak_abs_error": peak})
}
func run(args []string) error {
	if len(args) > 0 && args[0] == "compare" {
		if len(args) != 4 {
			return errors.New("usage: flighttrace compare run.csv measured_column predicted_column")
		}
		f, e := os.Open(args[1])
		if e != nil {
			return e
		}
		defer f.Close()
		return compare(f, args[2], args[3])
	}
	index, e := assets()
	if e != nil {
		return e
	}
	if len(args) == 1 && args[0] == "verify" {
		for _, item := range index {
			f, e := item.Open()
			if e != nil {
				return e
			}
			_, e = io.Copy(io.Discard, f)
			f.Close()
			if e != nil {
				return e
			}
		}
		fmt.Printf("Verified %d embedded files. %s/%s\n", len(index), runtime.GOOS, runtime.GOARCH)
		return nil
	}
	if len(args) > 1 || len(args) == 1 && args[0] != "serve" {
		fmt.Println("flighttrace [serve | verify | compare run.csv measured_column predicted_column]")
		return nil
	}
	l, e := net.Listen("tcp4", addr)
	if e != nil {
		return e
	}
	fmt.Println("SWORT FlightTrace  /  Local simulation\n" + origin + "/?coach=best#electrical\nKeep this window open. Press Ctrl+C to stop.")
	if len(args) == 0 {
		cmd := exec.Command("xdg-open", origin+"/?coach=best#electrical")
		if runtime.GOOS == "windows" {
			cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", origin+"/?coach=best#electrical")
		}
		if err := cmd.Start(); err == nil {
			go cmd.Wait()
		}
	}
	s := http.Server{Handler: serve(index), MaxHeaderBytes: 32768, ReadTimeout: 10 * time.Second, ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second}
	return s.Serve(l)
}
func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
