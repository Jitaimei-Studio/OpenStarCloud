using System;
using System.IO;
using System.Text;

internal static class ZipDebug
{
    private static void Main(string[] args)
    {
        string p = args[0];
        using (FileStream fs = new FileStream(p, FileMode.Open, FileAccess.Read))
        {
            long len = fs.Length;
            int tailLen = (int)Math.Min(66000L, len);
            byte[] tail = new byte[tailLen];
            fs.Seek(len - tailLen, SeekOrigin.Begin);
            ReadExactly(fs, tail, 0, tailLen);
            int eocd = -1;
            for (int i = tailLen - 22; i >= 0; i--)
            {
                if (tail[i] == 0x50 && tail[i+1] == 0x4b && tail[i+2] == 0x05 && tail[i+3] == 0x06) { eocd=i; break; }
            }
            Console.WriteLine("len=" + len + " tailLen=" + tailLen + " eocd=" + eocd);
            int count = BitConverter.ToUInt16(tail, eocd + 10);
            long cdOffset = BitConverter.ToUInt32(tail, eocd + 16);
            Console.WriteLine("count=" + count + " cdOffset=" + cdOffset);
            Console.WriteLine("tail@eocd=" + BitConverter.ToString(tail, eocd, 22));
            fs.Seek(cdOffset, SeekOrigin.Begin);
            BinaryReader br = new BinaryReader(fs, Encoding.UTF8);
            uint sig = br.ReadUInt32();
            Console.WriteLine("sig=0x" + sig.ToString("x8") + " expected=0x02014b50" + " pos=" + fs.Position);
            Console.WriteLine("next=" + BitConverter.ToString(br.ReadBytes(8)));
        }
    }
    private static void ReadExactly(Stream s, byte[] b, int o, int c)
    {
        int d=0; while(d<c){ int r=s.Read(b,o+d,c-d); if(r<=0) throw new EndOfStreamException(); d+=r; }
    }
}
