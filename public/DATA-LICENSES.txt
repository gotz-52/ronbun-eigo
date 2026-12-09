# データの出典とライセンス

このアプリのコード以外のデータは、以下の出典にもとづく。

## 単語コース（public/courses.json）
- New General Service List 1.01（NGSL）、TOEIC Service List 1.1（TSL）、Business Service List 1.01（BSL）、New Academic Word List 1.0（NAWL）
  - 著作者: Charles Browne, Brent Culligan, Joseph Phillips
  - ライセンス: Creative Commons Attribution-ShareAlike 4.0 International（CC BY-SA 4.0） https://creativecommons.org/licenses/by-sa/4.0/
  - 入手元: R パッケージ word.lists（https://github.com/antdurrant/word.lists 、MIT）に含まれるデータ
  - 変更点: 語の抽出、BSL から TSL との重複を除去、和訳（EJDict）と発音記号（CMUdict）を付加。この改変物（courses.json のうち上記リスト由来の部分）は CC BY-SA 4.0 で提供する。
- 「上級語彙」コースの語の選定は本アプリ独自（scripts/advanced_words.txt）。
- 和訳: EJDict-hand（パブリックドメイン／CC0） https://github.com/kujirahand/EJDict
- 発音記号: CMU Pronouncing Dictionary 0.7b を IPA に変換したもの。以下はその著作権表示。

```
Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
   The contents of this file are deemed to be source code.

2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in
   the documentation and/or other materials provided with the
   distribution.

This work was supported in part by funding from the Defense Advanced
Research Projects Agency, the Office of Naval Research and the National
Science Foundation of the United States of America, and by member
companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
the contributions of many volunteers to the expansion and improvement of
this dictionary.

THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

========================================================================


NOTES  ;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;

[20080401] (air)  New dict file format introduced
- comments (like this section) are allowed
- file name is major version; vers/rev information is now in the header


;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
```

## 辞書（public/dict.json）
- EJDict-hand（パブリックドメイン／CC0）

## 英英辞典（public/wn/）
- WordNet 3.1（Princeton University）。npm パッケージ wordnet-db 3.1.14 のデータから、見出し語ごとに最大4つの語義・定義・用例を抜き出して変換。以下はその使用許諾。

```
WordNet Release 3.0

This software and database is being provided to you, the LICENSEE, by  
Princeton University under the following license.  By obtaining, using  
and/or copying this software and database, you agree that you have  
read, understood, and will comply with these terms and conditions.:  
  
Permission to use, copy, modify and distribute this software and  
database and its documentation for any purpose and without fee or  
royalty is hereby granted, provided that you agree to comply with  
the following copyright notice and statements, including the disclaimer,  
and that the same appear on ALL copies of the software, database and  
documentation, including modifications that you make for internal  
use or for distribution.  
  
WordNet 3.0 Copyright 2006 by Princeton University.  All rights reserved.  
  
THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON  
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR  
IMPLIED.  BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON  
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-  
ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE  
OF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT  
INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR  
OTHER RIGHTS.  
  
The name of Princeton University or Princeton may not be used in  
advertising or publicity pertaining to distribution of the software  
and/or database.  Title to copyright in this software, database and  
any associated documentation shall at all times remain with  
Princeton University and LICENSEE agrees to preserve same.
```

## 医学用語の英英（public/mesh/）
- Medical Subject Headings（MeSH）2026年版、米国国立医学図書館（NLM）作成。ASCII 版の記述子（d2026.bin）から、見出し語・同義語とスコープノート（定義）を抜き出して変換（長い定義は省略、大文字表記の一部を小文字化）。
- 内容は NLM が作成したものだが、本アプリでの変換・省略は NLM の確認を受けておらず、NLM が本アプリを推奨するものではない。利用条件は NLM の MeSH 利用規約による（https://www.nlm.nih.gov/databases/download/terms_and_conditions_mesh.html 【要検証】）。

## 文法問題・イディオム・会話・発音の教材、学術表現・日常会話フレーズ
- 本アプリ用に作成したもの（src/grammar.js, src/idioms.js, src/speakdata.js, src/decks.js, src/phrases.js, src/medroots.js, src/erdata.js）。測定用の実在しない語（src/measure.js）も同様。
