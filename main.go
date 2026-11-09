package main

import (
	"embed"
	"fmt"
	"log"
	"log/slog"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	_ "github.com/Zennixxx/project-zen-editor/internal/events" // registers the typed events
	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/settings"
	"github.com/Zennixxx/project-zen-editor/internal/window"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	dir, err := appdata.Dir()
	if err != nil {
		return err
	}
	logs, err := logx.Init(dir)
	if err != nil {
		return err
	}
	defer func() { _ = logs.Close() }()

	var workspace string
	if len(os.Args) > 1 {
		workspace = os.Args[1]
	}
	windows := window.New(dir)

	app := application.New(application.Options{
		Name:        "zen-editor",
		Description: "Personal desktop code editor",
		Services: []application.Service{
			application.NewService(settings.New(dir, workspace)),
			application.NewService(windows),
		},
		Assets:  application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
		Windows: application.WindowsOptions{AdditionalBrowserArgs: webviewArgs()},
	})
	window.Open(windows, app)

	slog.Info("starting", "workspace", workspace)
	if err := app.Run(); err != nil {
		return fmt.Errorf("run app: %w", err)
	}
	return nil
}

// webviewArgs lets UI tests attach to the real WebView2 over CDP.
func webviewArgs() []string {
	if port := os.Getenv("ZEN_REMOTE_DEBUG_PORT"); port != "" {
		return []string{"--remote-debugging-port=" + port}
	}
	return nil
}
