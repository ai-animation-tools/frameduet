package project

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"io"
)

// jpegOrientation читает Orientation из первого пригодного сегмента APP1 до растра.
func jpegOrientation(source io.Reader) uint16 {
	reader := bufio.NewReader(source)
	if _, err := reader.Discard(2); err != nil {
		return 1
	}
	for {
		prefix, err := reader.ReadByte()
		if err != nil || prefix != 0xff {
			return 1
		}
		marker, err := reader.ReadByte()
		for err == nil && marker == 0xff {
			marker, err = reader.ReadByte()
		}
		if err != nil || marker == 0xda || marker == 0xd9 {
			return 1
		}
		if marker == 0x01 || (marker >= 0xd0 && marker <= 0xd7) {
			continue
		}
		var length uint16
		if err := binary.Read(reader, binary.BigEndian, &length); err != nil || length < 2 {
			return 1
		}
		size := int(length) - 2
		if marker != 0xe1 {
			if _, err := reader.Discard(size); err != nil {
				return 1
			}
			continue
		}
		data := make([]byte, size)
		if _, err := io.ReadFull(reader, data); err != nil {
			return 1
		}
		if tiff, ok := bytes.CutPrefix(data, []byte("Exif\x00\x00")); ok {
			if value := tiffOrientation(tiff); value != 0 {
				return value
			}
		}
	}
}

// tiffOrientation читает одиночное значение SHORT из каталога основного изображения.
func tiffOrientation(data []byte) uint16 {
	if len(data) < 8 {
		return 0
	}
	var order binary.ByteOrder
	switch string(data[:2]) {
	case "II":
		order = binary.LittleEndian
	case "MM":
		order = binary.BigEndian
	default:
		return 0
	}
	offset := order.Uint32(data[4:8])
	if order.Uint16(data[2:4]) != 42 || uint64(offset) > uint64(len(data)-2) {
		return 0
	}
	directory := data[offset:]
	count := int(order.Uint16(directory[:2]))
	if count > (len(directory)-2)/12 {
		return 0
	}
	for i := range count {
		field := directory[2+i*12 : 2+(i+1)*12]
		if order.Uint16(field[:2]) == 0x112 && order.Uint16(field[2:4]) == 3 && order.Uint32(field[4:8]) == 1 {
			return order.Uint16(field[8:10])
		}
	}
	return 0
}
