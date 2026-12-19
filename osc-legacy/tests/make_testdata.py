# -*- coding: utf-8 -*-
"""生成测试目录 (只在本机开发时用, 不属于运行时代码)。"""
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, 'testdata')


def ensure(path):
    if not os.path.isdir(path):
        os.makedirs(path)


def write_bytes(path, data):
    f = open(path, 'wb')
    try:
        f.write(data)
    finally:
        f.close()


def main():
    ensure(DATA)
    # 1) 中文名文件
    write_bytes(os.path.join(DATA, u'\u4e2d\u6587\u6587\u4ef6.txt'),
                u'第一行中文内容\n第二行 hello\n'.encode('utf-8'))
    # 2) 子目录 + 中文目录名 + 空格
    sub = os.path.join(DATA, u'\u5206\u7c7b \u76ee\u5f55')
    ensure(sub)
    write_bytes(os.path.join(sub, u'\u5b50\u6587\u4ef6-\u6d4b\u8bd5.txt'),
                u'子目录里的中文文件\n'.encode('utf-8'))
    # 3) 特殊字符: % + # 空格 括号
    write_bytes(os.path.join(DATA, u'100%\u6d4b\u8bd5+a#b \u6587\u4ef6.txt'),
                u'special chars: % + # space\n'.encode('utf-8'))
    # 4) 大文件 8 MiB, 每字节可预测, 用来校验 Range 偏移
    big = os.path.join(DATA, u'\u5927\u6587\u4ef6.bin')
    if not (os.path.isfile(big) and os.path.getsize(big) == 8 * 1024 * 1024):
        f = open(big, 'wb')
        try:
            chunk = 256 * 1024
            written = 0
            while written < 8 * 1024 * 1024:
                buf = bytearray()
                for i in range(chunk):
                    buf.append(((written + i) * 37 + 11) % 251)
                f.write(bytes(buf))
                written += chunk
        finally:
            f.close()
    # 5) 空文件 (Range 416 用例)
    write_bytes(os.path.join(DATA, u'empty.txt'), '')
    # 6) 无扩展名文件
    write_bytes(os.path.join(DATA, u'README-plain'), 'plain file without ext\n')
    print('testdata ready: %s' % DATA)


if __name__ == '__main__':
    main()
