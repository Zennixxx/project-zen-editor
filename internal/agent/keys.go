package agent

import (
	"errors"

	"github.com/zalando/go-keyring"
)

const (
	keyringService = "zen-editor"
	keyringUser    = "gemini-api-key"
)

// keyStore keeps the API key in the OS credential store.
type keyStore interface {
	Get() (string, error)
	Set(key string) error
	Delete() error
}

type osKeyring struct{}

func (osKeyring) Get() (string, error) {
	key, err := keyring.Get(keyringService, keyringUser)
	if errors.Is(err, keyring.ErrNotFound) {
		return "", nil
	}
	return key, err
}

func (osKeyring) Set(key string) error { return keyring.Set(keyringService, keyringUser, key) }

func (osKeyring) Delete() error {
	err := keyring.Delete(keyringService, keyringUser)
	if errors.Is(err, keyring.ErrNotFound) {
		return nil
	}
	return err
}
