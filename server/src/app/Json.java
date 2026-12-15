package app;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Small strict JSON reader and writer. No dependencies. */
final class Json {
  private Json() {}

  static final class ParseException extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    ParseException(String message) {
      super(message);
    }
  }

  static Object parse(String text) {
    if (text == null) {
      throw new ParseException("No JSON text.");
    }
    Parser parser = new Parser(text);
    Object value = parser.value(0);
    parser.skipSpace();
    if (!parser.atEnd()) {
      throw new ParseException("Unexpected text after JSON value.");
    }
    return value;
  }

  static String write(Object value) {
    StringBuilder out = new StringBuilder();
    writeValue(value, out);
    return out.toString();
  }

  static Map<String, Object> object(Object value) {
    if (!(value instanceof Map<?, ?> map)) {
      throw new ParseException("Expected a JSON object.");
    }
    Map<String, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      copy.put(String.valueOf(entry.getKey()), entry.getValue());
    }
    return copy;
  }

  static List<Object> array(Object value) {
    if (!(value instanceof List<?> list)) {
      throw new ParseException("Expected a JSON array.");
    }
    return new ArrayList<>(list);
  }

  static String text(Object value) {
    return value instanceof String text ? text : null;
  }

  static String text(Map<String, Object> map, String key) {
    return map.get(key) instanceof String text ? text : null;
  }

  static boolean bool(Map<String, Object> map, String key) {
    return Boolean.TRUE.equals(map.get(key));
  }

  private static void writeValue(Object value, StringBuilder out) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof String text) {
      writeString(text, out);
    } else if (value instanceof Boolean flag) {
      out.append(flag ? "true" : "false");
    } else if (value instanceof Number number) {
      writeNumber(number, out);
    } else if (value instanceof Map<?, ?> map) {
      out.append('{');
      boolean first = true;
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        if (!first) {
          out.append(',');
        }
        first = false;
        writeString(String.valueOf(entry.getKey()), out);
        out.append(':');
        writeValue(entry.getValue(), out);
      }
      out.append('}');
    } else if (value instanceof Iterable<?> list) {
      out.append('[');
      boolean first = true;
      for (Object item : list) {
        if (!first) {
          out.append(',');
        }
        first = false;
        writeValue(item, out);
      }
      out.append(']');
    } else {
      throw new IllegalArgumentException("Cannot write JSON value of type " + value.getClass());
    }
  }

  private static void writeNumber(Number number, StringBuilder out) {
    double check = number.doubleValue();
    if (!Double.isFinite(check)) {
      throw new IllegalArgumentException("JSON cannot hold a non-finite number.");
    }
    if (number instanceof Double || number instanceof Float) {
      if (check == Math.rint(check) && Math.abs(check) < 9.0e15) {
        out.append((long) check);
      } else {
        out.append(number);
      }
    } else {
      out.append(number);
    }
  }

  private static void writeString(String text, StringBuilder out) {
    out.append('"');
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\n' -> out.append("\\n");
        case '\r' -> out.append("\\r");
        case '\t' -> out.append("\\t");
        case '\b' -> out.append("\\b");
        case '\f' -> out.append("\\f");
        default -> {
          if (c < 0x20 || c == 0x2028 || c == 0x2029) {
            out.append(String.format("\\u%04x", (int) c));
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }

  private static final class Parser {
    private final String text;
    private int index;

    Parser(String text) {
      this.text = text;
    }

    boolean atEnd() {
      return index >= text.length();
    }

    void skipSpace() {
      while (index < text.length()) {
        char c = text.charAt(index);
        if (c == ' ' || c == '\n' || c == '\r' || c == '\t') {
          index++;
        } else {
          break;
        }
      }
    }

    Object value(int depth) {
      if (depth > 40) {
        throw new ParseException("JSON is nested too deeply.");
      }
      skipSpace();
      if (atEnd()) {
        throw new ParseException("JSON ended early.");
      }
      char c = text.charAt(index);
      return switch (c) {
        case '{' -> object(depth + 1);
        case '[' -> array(depth + 1);
        case '"' -> string();
        case 't' -> literal("true", Boolean.TRUE);
        case 'f' -> literal("false", Boolean.FALSE);
        case 'n' -> literal("null", null);
        default -> {
          if (c == '-' || (c >= '0' && c <= '9')) {
            yield number();
          }
          throw new ParseException("Unexpected character in JSON.");
        }
      };
    }

    private Object literal(String word, Object value) {
      if (!text.startsWith(word, index)) {
        throw new ParseException("Unexpected JSON literal.");
      }
      index += word.length();
      return value;
    }

    private Map<String, Object> object(int depth) {
      Map<String, Object> map = new LinkedHashMap<>();
      index++;
      skipSpace();
      if (!atEnd() && text.charAt(index) == '}') {
        index++;
        return map;
      }
      while (true) {
        skipSpace();
        if (atEnd() || text.charAt(index) != '"') {
          throw new ParseException("Expected a key in the JSON object.");
        }
        String key = string();
        skipSpace();
        expect(':');
        map.put(key, value(depth));
        skipSpace();
        if (atEnd()) {
          throw new ParseException("JSON object is not closed.");
        }
        char c = text.charAt(index++);
        if (c == '}') {
          return map;
        }
        if (c != ',') {
          throw new ParseException("Expected a comma in the JSON object.");
        }
      }
    }

    private List<Object> array(int depth) {
      List<Object> list = new ArrayList<>();
      index++;
      skipSpace();
      if (!atEnd() && text.charAt(index) == ']') {
        index++;
        return list;
      }
      while (true) {
        list.add(value(depth));
        skipSpace();
        if (atEnd()) {
          throw new ParseException("JSON array is not closed.");
        }
        char c = text.charAt(index++);
        if (c == ']') {
          return list;
        }
        if (c != ',') {
          throw new ParseException("Expected a comma in the JSON array.");
        }
      }
    }

    private String string() {
      index++;
      StringBuilder out = new StringBuilder();
      while (!atEnd()) {
        char c = text.charAt(index++);
        if (c == '"') {
          return out.toString();
        }
        if (c == '\\') {
          if (atEnd()) {
            throw new ParseException("Bad escape in JSON string.");
          }
          char escape = text.charAt(index++);
          switch (escape) {
            case '"' -> out.append('"');
            case '\\' -> out.append('\\');
            case '/' -> out.append('/');
            case 'b' -> out.append('\b');
            case 'f' -> out.append('\f');
            case 'n' -> out.append('\n');
            case 'r' -> out.append('\r');
            case 't' -> out.append('\t');
            case 'u' -> {
              if (index + 4 > text.length()) {
                throw new ParseException("Short unicode escape in JSON.");
              }
              String hex = text.substring(index, index + 4);
              try {
                out.append((char) Integer.parseInt(hex, 16));
              } catch (NumberFormatException error) {
                throw new ParseException("Bad unicode escape in JSON.");
              }
              index += 4;
            }
            default -> throw new ParseException("Bad escape in JSON string.");
          }
        } else if (c < 0x20) {
          throw new ParseException("Control character in JSON string.");
        } else {
          out.append(c);
        }
      }
      throw new ParseException("JSON string is not closed.");
    }

    private Object number() {
      int start = index;
      if (text.charAt(index) == '-') {
        index++;
      }
      int digits = index;
      while (index < text.length() && Character.isDigit(text.charAt(index))) {
        index++;
      }
      if (index == digits) {
        throw new ParseException("Bad number in JSON.");
      }
      boolean decimal = false;
      if (index < text.length() && text.charAt(index) == '.') {
        decimal = true;
        index++;
        int fraction = index;
        while (index < text.length() && Character.isDigit(text.charAt(index))) {
          index++;
        }
        if (index == fraction) {
          throw new ParseException("Bad number in JSON.");
        }
      }
      if (index < text.length() && (text.charAt(index) == 'e' || text.charAt(index) == 'E')) {
        decimal = true;
        index++;
        if (index < text.length() && (text.charAt(index) == '+' || text.charAt(index) == '-')) {
          index++;
        }
        int exponent = index;
        while (index < text.length() && Character.isDigit(text.charAt(index))) {
          index++;
        }
        if (index == exponent) {
          throw new ParseException("Bad number in JSON.");
        }
      }
      String raw = text.substring(start, index);
      try {
        if (decimal) {
          return Double.parseDouble(raw);
        }
        long value = Long.parseLong(raw);
        return value;
      } catch (NumberFormatException error) {
        throw new ParseException("Number out of range in JSON.");
      }
    }

    private void expect(char wanted) {
      if (atEnd() || text.charAt(index) != wanted) {
        throw new ParseException("Expected '" + wanted + "' in JSON.");
      }
      index++;
    }
  }
}
