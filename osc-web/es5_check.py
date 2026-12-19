#!/usr/bin/env python3
"""OpenStarCloud ES5 语法检查。

先使用 esprima 做完整解析，再遍历 AST 与 token，拒绝 ES6+ 构造。
用法：
    C:\\Python314\\python.exe es5_check.py app.js
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

try:
    import esprima
except ImportError:
    print("缺少 esprima，请执行：C:\\Python314\\python.exe -m pip install esprima", file=sys.stderr)
    raise SystemExit(2)


BANNED_NODE_TYPES = {
    "ArrowFunctionExpression": "箭头函数",
    "TemplateLiteral": "模板字符串",
    "TaggedTemplateExpression": "标签模板字符串",
    "ClassDeclaration": "class",
    "ClassExpression": "class",
    "ForOfStatement": "for...of",
    "SpreadElement": "展开运算符",
    "RestElement": "剩余参数",
    "AssignmentPattern": "默认参数/解构赋值",
    "ObjectPattern": "解构赋值",
    "ArrayPattern": "解构赋值",
    "YieldExpression": "yield",
    "AwaitExpression": "await",
    "ImportDeclaration": "import",
    "ExportNamedDeclaration": "export",
    "ExportDefaultDeclaration": "export",
    "ExportAllDeclaration": "export",
    "MetaProperty": "new.target",
    "Super": "super",
    "ImportExpression": "动态 import",
    "ChainExpression": "可选链",
}

BANNED_IDENTIFIERS = {
    "Promise": "Promise",
    "Map": "Map",
    "Set": "Set",
    "WeakMap": "WeakMap",
    "WeakSet": "WeakSet",
    "fetch": "fetch",
    "Symbol": "Symbol",
    "Proxy": "Proxy",
    "Reflect": "Reflect",
}

BANNED_OPERATORS = {"**", "**=", "=>", "?."}

BANNED_TOKENS = {
    "let": "let",
    "const": "const",
    "class": "class",
    "async": "async",
    "await": "await",
    "yield": "yield",
    "import": "import",
    "export": "export",
    "extends": "extends",
    "super": "super",
    "of": "for...of 的 of",
    "=>": "箭头函数",
    "...": "展开运算符",
    "?.": "可选链",
    "**": "幂运算符",
    "**=": "幂赋值运算符",
    "`": "模板字符串",
}


def walk(value: Any, visit) -> None:
    if isinstance(value, list):
        for item in value:
            walk(item, visit)
        return
    if isinstance(value, dict):
        visit(value)
        for key, item in value.items():
            if key in ("loc", "range", "tokens", "comments"):
                continue
            walk(item, visit)
        return
    if hasattr(value, "__dict__"):
        walk(vars(value), visit)


def line_of(source: str, offset: int) -> int:
    return source.count("\n", 0, offset) + 1


def check_block_functions(source: str, ast: Any) -> list[str]:
    """ES5 strict mode forbids function declarations in nested blocks."""
    problems: list[str] = []

    def visit(node, parent=None, parent_key=None, grand=None):
        if not isinstance(node, dict):
            return
        if node.get("type") == "FunctionDeclaration":
            allowed = parent is None or parent.get("type") == "Program"
            if (not allowed and parent is not None and parent.get("type") == "BlockStatement"
                    and grand is not None
                    and grand.get("type") in ("FunctionDeclaration", "FunctionExpression")
                    and grand.get("body") is parent):
                allowed = True
            if not allowed:
                offsets = node.get("range") or [0, 0]
                problems.append("第 %d 行：ES5 strict 禁止块级函数声明 %s" % (
                    line_of(source, offsets[0]),
                    (node.get("id") or {}).get("name") or "anonymous",
                ))
        for key, value in node.items():
            if key in ("loc", "range", "tokens", "comments"):
                continue
            if isinstance(value, dict):
                visit(value, node, key, parent)
            elif isinstance(value, list):
                for item in value:
                    if isinstance(item, dict):
                        visit(item, node, key, parent)

    if hasattr(ast, "toDict"):
        ast = ast.toDict()
    visit(ast)
    return problems


def check_ast(source: str, ast: Any) -> list[str]:
    problems: list[str] = []
    problems.extend(check_block_functions(source, ast))

    def visit(node: dict) -> None:
        node_type = node.get("type")
        offsets = node.get("range") or [0, 0]
        line = line_of(source, offsets[0])

        if node_type in BANNED_NODE_TYPES:
            problems.append("第 %d 行：禁止 %s（%s）" % (line, BANNED_NODE_TYPES[node_type], node_type))

        if node_type == "VariableDeclaration" and node.get("kind") in ("let", "const"):
            problems.append("第 %d 行：禁止 %s 声明" % (line, node.get("kind")))

        if node_type in ("FunctionDeclaration", "FunctionExpression"):
            if node.get("generator"):
                problems.append("第 %d 行：禁止 generator 函数" % line)
            if node.get("isAsync") or node.get("async"):
                problems.append("第 %d 行：禁止 async 函数" % line)

        if node_type == "Property":
            if node.get("shorthand"):
                problems.append("第 %d 行：禁止对象属性简写" % line)
            if node.get("method"):
                problems.append("第 %d 行：禁止对象方法简写" % line)
            if node.get("computed"):
                problems.append("第 %d 行：禁止计算属性名" % line)

        if node_type == "Identifier":
            name = node.get("name")
            if name in BANNED_IDENTIFIERS:
                problems.append("第 %d 行：禁止使用 %s" % (line, name))

        if node_type in ("BinaryExpression", "AssignmentExpression"):
            operator = node.get("operator")
            if operator in BANNED_OPERATORS:
                problems.append("第 %d 行：禁止运算符 %s" % (line, operator))

        if node_type == "Literal":
            raw = str(node.get("raw") or "")
            if raw.startswith("/") and (raw.endswith("/u") or raw.endswith("/y")):
                problems.append("第 %d 行：禁止 ES6 正则标记 u/y" % line)

    walk(ast, visit)
    return problems


def field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def check_tokens(source: str) -> list[str]:
    problems: list[str] = []
    tokens = esprima.tokenize(source, {"range": True, "loc": True})

    for token in tokens:
        token_type = field(token, "type")
        value = field(token, "value")
        offset = (field(token, "range") or [0, 0])[0]
        line = line_of(source, offset)

        if token_type in ("String", "Numeric", "RegularExpression", "Template"):
            if token_type == "RegularExpression" and any(ord(ch) > 127 for ch in str(value)):
                problems.append("第 %d 行：正则字面量含非 ASCII 字符，请改用 \\uXXXX" % line)
            continue

        if token_type == "Punctuator" and value in BANNED_TOKENS:
            problems.append("第 %d 行：禁止符号 %s（%s）" % (line, value, BANNED_TOKENS[value]))

        if token_type == "Keyword" and value in BANNED_TOKENS:
            problems.append("第 %d 行：禁止关键字 %s（%s）" % (line, value, BANNED_TOKENS[value]))

        if token_type == "Identifier" and value in BANNED_IDENTIFIERS:
            problems.append("第 %d 行：禁止标识符 %s" % (line, value))

    return problems


def scan_raw(source: str) -> list[str]:
    """作为 AST 检查之外的兜底，扫描源码中的危险字符。

    先屏蔽字符串、正则、模板与注释，避免 JSDoc 的 /** 之类产生误报。
    """
    problems: list[str] = []
    chars = list(source)
    tokens = esprima.tokenize(source, {"range": True, "comment": True})
    for token in tokens:
        if field(token, "type") in (
            "String",
            "RegularExpression",
            "Template",
            "LineComment",
            "BlockComment",
        ):
            token_range = field(token, "range") or [0, 0]
            for index in range(token_range[0], token_range[1]):
                chars[index] = " "
    masked = "".join(chars)

    checks = [
        ("`", "模板字符串反引号"),
        ("=>", "箭头函数"),
        ("...", "三个连续点（展开/剩余）"),
        ("?.", "可选链"),
        ("**", "幂运算符"),
    ]
    for needle, label in checks:
        start = 0
        while True:
            index = masked.find(needle, start)
            if index < 0:
                break
            problems.append("第 %d 行：源码出现 %s" % (line_of(source, index), label))
            start = index + len(needle)
    return problems


def main() -> int:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "app.js")
    if not path.is_file():
        print("文件不存在：%s" % path, file=sys.stderr)
        return 2

    source = path.read_text(encoding="utf-8")
    print("检查文件：%s（%d 字符）" % (path, len(source)))

    try:
        ast = esprima.parseScript(
            source,
            {"range": True, "loc": True, "tokens": True, "comment": True},
        )
    except Exception as exc:
        print("RESULT: FAIL")
        print("esprima 解析失败：%s" % exc)
        return 1

    print("esprima 解析：OK")

    problems = []
    problems.extend(check_ast(source, ast))
    problems.extend(check_tokens(source))
    problems.extend(scan_raw(source))

    if problems:
        print("RESULT: FAIL")
        for problem in problems:
            print("  - " + problem)
        return 1

    print("AST 检查：OK（未发现 ES6+ 节点）")
    print("Token 检查：OK（未发现禁用关键字/符号/全局对象）")
    print("源码兜底扫描：OK")
    print("RESULT: PASS（符合 ES5）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
