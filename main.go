package main

import (
	"embed"
	"fmt"
	"log"
	"log/slog"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/Zennixxx/project-zen-editor/internal/agent"
	"github.com/Zennixxx/project-zen-editor/internal/appdata"
	"github.com/Zennixxx/project-zen-editor/internal/dap"
	"github.com/Zennixxx/project-zen-editor/internal/documents"
	_ "github.com/Zennixxx/project-zen-editor/internal/events" // registers the typed events
	"github.com/Zennixxx/project-zen-editor/internal/fs"
	"github.com/Zennixxx/project-zen-editor/internal/git"
	"github.com/Zennixxx/project-zen-editor/internal/logx"
	"github.com/Zennixxx/project-zen-editor/internal/lsp"
	"github.com/Zennixxx/project-zen-editor/internal/search"
	"github.com/Zennixxx/project-zen-editor/internal/settings"
	"github.com/Zennixxx/project-zen-editor/internal/terminal"
	"github.com/Zennixxx/project-zen-editor/internal/window"
	"github.com/Zennixxx/project-zen-editor/internal/workspace"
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

	var folder string
	if len(os.Args) > 1 {
		folder = os.Args[1]
	}
	workspaces := workspace.New(dir, folder)
	current := workspaces.Current()
	config := settings.New(dir, current)
	files := fs.New(current)
	finder := search.New(current)
	terminals := terminal.New(current)
	repo := git.New(current, files.Delete)
	servers := lsp.New(current)
	assistant := agent.New(dir, current, config, terminals)
	debugger := dap.New(dir, current, config)
	documentsSvc := documents.New()
	workspaces.OnChange(config.SetWorkspace)
	workspaces.OnChange(files.SetRoot)
	workspaces.OnChange(finder.SetRoot)
	workspaces.OnChange(terminals.SetRoot)
	workspaces.OnChange(repo.SetRoot)
	workspaces.OnChange(servers.SetRoot)
	workspaces.OnChange(assistant.SetRoot)
	workspaces.OnChange(debugger.SetRoot)
	windows := window.New(dir)

	app := application.New(application.Options{
		Name:        "zen-editor",
		Description: "Personal desktop code editor",
		Services: []application.Service{
			application.NewService(config),
			application.NewService(windows),
			application.NewService(workspaces),
			application.NewService(files),
			application.NewService(finder),
			application.NewService(terminals),
			application.NewService(repo),
			application.NewService(servers),
			application.NewService(assistant),
			application.NewService(debugger),
			application.NewService(documentsSvc),
		},
		Assets:  application.AssetOptions{Handler: application.AssetFileServerFS(assets)},
		Windows: application.WindowsOptions{AdditionalBrowserArgs: webviewArgs()},
	})
	window.Open(windows, app)

	slog.Info("starting", "workspace", current)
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
