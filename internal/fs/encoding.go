package fs

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"runtime"
	"strings"
	"unicode/utf16"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
)

// Encoding names a text encoding the editor can read and write.
type Encoding string

// The supported encodings.
const (
	UTF8        Encoding = "utf8"
	UTF8BOM     Encoding = "utf8bom"
	UTF16LE     Encoding = "utf16le"
	UTF16BE     Encoding = "utf16be"
	Windows1251 Encoding = "windows1251"
)

// EOL names a line ending.
type EOL string

// The supported line endings.
const (
	LF   EOL = "lf"
	CRLF EOL = "crlf"
)

const binarySniffBytes = 8000

var (
	bomUTF8    = []byte{0xEF, 0xBB, 0xBF}
	bomUTF16LE = []byte{0xFF, 0xFE}
	bomUTF16BE = []byte{0xFE, 0xFF}
)

// Detect reports the encoding of data. ok is false for binary content and for
// text in an encoding that cannot be told apart from binary without guessing.
func Detect(data []byte) (encoding Encoding, ok bool) {
	switch {
	case bytes.HasPrefix(data, bomUTF8):
		return UTF8BOM, true
	case bytes.HasPrefix(data, bomUTF16LE):
		return UTF16LE, len(data)%2 == 0
	case bytes.HasPrefix(data, bomUTF16BE):
		return UTF16BE, len(data)%2 == 0
	}
	if bytes.IndexByte(data[:min(len(data), binarySniffBytes)], 0) >= 0 {
		return UTF8, false
	}
	return UTF8, utf8.Valid(data)
}

// Decode converts data to UTF-8 text, dropping the BOM of the encoding.
func Decode(data []byte, encoding Encoding) (string, error) {
	switch encoding {
	case UTF8:
		return strings.ToValidUTF8(string(data), "�"), nil
	case UTF8BOM:
		return strings.ToValidUTF8(string(bytes.TrimPrefix(data, bomUTF8)), "�"), nil
	case UTF16LE:
		return decodeUTF16(bytes.TrimPrefix(data, bomUTF16LE), binary.LittleEndian), nil
	case UTF16BE:
		return decodeUTF16(bytes.TrimPrefix(data, bomUTF16BE), binary.BigEndian), nil
	case Windows1251:
		text, err := charmap.Windows1251.NewDecoder().Bytes(data)
		if err != nil {
			return "", fmt.Errorf("decode windows-1251: %w", err)
		}
		return string(text), nil
	default:
		return "", fmt.Errorf("decode: unknown encoding %q", encoding)
	}
}

func decodeUTF16(data []byte, order binary.ByteOrder) string {
	units := make([]uint16, len(data)/2)
	for i := range units {
		units[i] = order.Uint16(data[i*2:])
	}
	return string(utf16.Decode(units))
}

// ErrUnencodable means the text has characters the target encoding cannot hold.
var ErrUnencodable = errors.New("text has characters this encoding cannot represent")

// Encode converts UTF-8 text to encoding, adding its BOM. A non-empty eol
// rewrites every line ending; an empty one leaves them as they are.
func Encode(text string, encoding Encoding, eol EOL) ([]byte, error) {
	if eol != "" {
		text = normalizeEOL(text, eol)
	}
	switch encoding {
	case UTF8:
		return []byte(text), nil
	case UTF8BOM:
		return append(bytes.Clone(bomUTF8), text...), nil
	case UTF16LE:
		return encodeUTF16(text, bomUTF16LE, binary.LittleEndian), nil
	case UTF16BE:
		return encodeUTF16(text, bomUTF16BE, binary.BigEndian), nil
	case Windows1251:
		data, err := charmap.Windows1251.NewEncoder().Bytes([]byte(text))
		if err != nil {
			return nil, fmt.Errorf("encode windows-1251: %w", ErrUnencodable)
		}
		return data, nil
	default:
		return nil, fmt.Errorf("encode: unknown encoding %q", encoding)
	}
}

func encodeUTF16(text string, bom []byte, order binary.AppendByteOrder) []byte {
	units := utf16.Encode([]rune(text))
	out := make([]byte, len(bom), len(bom)+len(units)*2)
	copy(out, bom)
	for _, unit := range units {
		out = order.AppendUint16(out, unit)
	}
	return out
}

func normalizeEOL(text string, eol EOL) string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	if eol == CRLF {
		return strings.ReplaceAll(text, "\n", "\r\n")
	}
	return text
}

// DetectEOL returns the dominant line ending of text. Text without line
// endings gets the platform default.
func DetectEOL(text string) EOL {
	crlf := strings.Count(text, "\r\n")
	lf := strings.Count(text, "\n") - crlf
	switch {
	case crlf > lf:
		return CRLF
	case lf > 0:
		return LF
	case runtime.GOOS == "windows":
		return CRLF
	default:
		return LF
	}
}
