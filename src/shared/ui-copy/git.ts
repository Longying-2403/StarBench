// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const git = [
  ['这个仓库有文件或文件夹的名字不是 UTF-8，Windows 无法按原名检出它。请先在主文件夹改好这个名字并提交，再试一次。', '這個儲存庫有檔案或資料夾的名稱不是 UTF-8，Windows 無法按原名簽出它。請先在主資料夾改好這個名稱並提交，再試一次。', 'A tracked file or folder name is not UTF-8. Windows cannot check it out under its original name. Rename it in the main folder and commit the change, then try again.'],
  [
    '处理好之前，先不要自己在这个仓库里运行 git（git status 也一样），git 会照着它做。不清楚这个仓库是从哪里来的话，就先不要用它。',
    '處理好之前，先不要自己在這個儲存庫中執行 git（git status 也一樣），git 會照著它做。不清楚這個儲存庫是從哪裡來的話，就先不要用它。',
    'Until this is resolved, do not run git in this repository yourself, even git status. Git would act on it. If you do not know where the repository came from, do not use it.'
  ],
  [
    '没有运行 git：{0} 不存在、不是文件夹，或者不完整（里面要有 HEAD、objects 和 refs）。git 这时会去找别的仓库，例如外层的仓库，去动那个仓库。把缺少的内容恢复好，再试一次。',
    '沒有執行 git：{0} 不存在、不是資料夾，或者不完整（裡面要有 HEAD、objects 和 refs）。git 這時會去找別的儲存庫，例如外層的儲存庫，去動那個儲存庫。把缺少的內容還原好，重試一次。',
    'Git did not run. {0} is missing, is not a folder, or is incomplete. It must contain HEAD, objects, and refs. Git would look for another repository, such as one in a parent folder, and operate on it. Restore the missing contents and try again.'
  ],
  [
    '没有运行 git：{0} 这个文件会让 git 改用另一个仓库的设置和内容，而你没有允许在那个仓库里运行 git。普通仓库的 .git 里没有这个文件。把它改名，再试一次。{1}',
    '沒有執行 git：{0} 這個檔案會讓 git 改用另一個儲存庫的設定和內容，而你沒有允許在那個儲存庫中執行 git。普通儲存庫的 .git 裡沒有這個檔案。把它改名，重試一次。{1}',
    'Git did not run. The file {0} directs Git to another repository’s settings and contents. You have not allowed Git to run in that repository. An ordinary repository has no such file in .git. Rename the file and try again. {1}'
  ],
  [
    '没有运行 git：这个仓库有一部分内容存在另一个仓库里（由 {0} 指定），而你没有允许在那个仓库里运行 git。用 git clone --shared 或 --reference 克隆就会这样。两个仓库你都清楚来历的话，在这个仓库的文件夹里打开终端，运行 git repack -a -d 把内容复制过来，确认没有报错后把上面那个文件改名，再试一次。不清楚来历的话，不要在里面运行 git。',
    '沒有執行 git：這個儲存庫有一部分內容存在另一個儲存庫中（由 {0} 指定），而你沒有允許在那個儲存庫中執行 git。用 git clone --shared 或 --reference 複製就會這樣。兩個儲存庫你都清楚來歷的話，在這個儲存庫的資料夾裡開啟終端機，執行 git repack -a -d 把內容複製過來，確認沒有報錯後把上面那個檔案改名，重試一次。不清楚來歷的話，不要在裡面執行 git。',
    'Git did not run. This repository stores some of its contents in another repository specified by {0}. You have not allowed Git to run there. This can happen with git clone --shared or --reference. If you know where both repositories came from, open a terminal in this repository, run git repack -a -d to copy the contents here, confirm it finished without errors, rename the file above, and try again. If you do not know their origins, do not run git in this repository.'
  ],
  [
    '没有运行 git：{0} 是 git 给一个 worktree 保存的记录，它不完整，或者不属于这个仓库。照着它，git 会用到别的仓库，或者没有检查过的设置。如果有别的程序正在建 worktree，等它完成再试一次。不是的话，把这个文件夹移到 .git 外面再试。对应的那个 worktree，里面的文件和它的 git 分支都还在，但应用用不了它，也删不掉在里面进行的会话。要删除那个会话，先把还需要的文件复制出来，自己删除那个 worktree 的文件夹，再在应用里删除会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。{1}',
    '沒有執行 git：{0} 是 git 給一個 worktree 儲存的紀錄，它不完整，或者不屬於這個儲存庫。照著它，git 會用到別的儲存庫，或者沒有檢查過的設定。如果有別的程式正在建 worktree，等它完成後再試一次。不是的話，把這個資料夾移到 .git 外面重試。對應的那個 worktree，裡面的檔案和它的 git 分支都還在，但應用程式用不了它，也刪不掉在裡面進行的對話。要刪除那個對話，先把還需要的檔案複製出來，自己刪除那個 worktree 的資料夾，再在應用程式裡刪除對話。已經提交到它的 git 分支上的改動不受影響，還沒合併的話，刪除對話時會先問你。{1}',
    'Git did not run. {0} is a worktree record that is incomplete or does not belong to this repository. Following it would make Git use another repository or unchecked settings. If another program is creating a worktree, wait for it to finish and try again. Otherwise, move this folder outside .git and retry. The worktree’s files and Git branch still exist, but StarBench cannot use the worktree or delete its conversation. To delete that conversation, first copy out the files you still need, delete the worktree folder yourself, then delete the conversation in StarBench. Changes committed to its branch are unaffected. If they have not been merged, StarBench will ask before deleting the conversation. {1}'
  ],
  [
    '没有运行 git：{0} 是一个链接。git 自己不会在这里建链接，而它写入和删除文件时会顺着链接走，可能改动或删除仓库外面的文件。只删链接本身、不要删它指向的内容，再试一次。那边的内容如果还要用，删掉链接之后再复制到这个位置。{1}',
    '沒有執行 git：{0} 是一個連結。git 自己不會在這裡建連結，而它寫入和刪除檔案時會順著連結走，可能改動或刪除儲存庫外面的檔案。只刪連結本身、不要刪它指向的內容，重試一次。那邊的內容如果還要用，刪掉連結之後再複製到這個位置。{1}',
    'Git did not run. {0} is a link. Git does not create links here and would follow this one when writing or deleting files. It could change or delete files outside the repository. Remove only the link, keeping its target intact, and try again. If you need the target’s contents here, copy them here after removing the link. {1}'
  ],
  [
    '没有运行 git：去 {0} 的路上有一个链接，指向别的电脑，或者看不出指向哪里，而 git 会照着它过去。让这个链接指向这台电脑上的位置，或者只删链接本身、不要删它指向的内容，再试一次。{1}',
    '沒有執行 git：去 {0} 的路上有一個連結，指向別的電腦，或者看不出指向哪裡，而 git 會照著它過去。讓這個連結指向這台電腦上的位置，或者只刪連結本身、不要刪它指向的內容，重試一次。{1}',
    'Git did not run. A link on the path to {0} points to another computer or has an unknown destination. Git would follow it. Point the link to a location on this computer, or remove just the link and keep its target intact. Then try again. {1}'
  ],
  [
    '没有运行 git：{0} 的名字里有不是文字的内容，所以看不出它是什么，按这里显示的名字找到的可能是另一个文件。git 不会给 .git 里的东西起这样的名字。把它移到 .git 外面，再试一次。',
    '沒有執行 git：{0} 的名稱裡有不是文字的內容，所以看不出它是什麼，按這裡顯示的名稱找到的可能是另一個檔案。git 不會給 .git 裡的東西起這樣的名稱。把它移到 .git 外面，重試一次。',
    'Git did not run. The name of {0} contains bytes that are not text, so StarBench cannot identify it reliably. Looking it up by the name shown here could find a different file. Git does not give entries in .git names like this. Move it outside .git and try again.'
  ],
  [
    '没有运行 git：{0} 应该是一个文件，现在却不是（例如是文件夹）。把它移走，再试一次。',
    '沒有執行 git：{0} 應該是一個檔案，現在卻不是（例如是資料夾）。把它移走，重試一次。',
    'Git did not run. {0} should be a file, but it is something else, such as a folder. Move it out of the way and try again.'
  ],
  [
    '没有运行 git：{0} 太大了（超过 {1} MB），应用不检查这么大的文件。这种文件一般只有几行。用文本编辑器删掉不需要的内容，再试一次。',
    '沒有執行 git：{0} 太大了（超過 {1} MB），應用程式不檢查這麼大的檔案。這種檔案一般只有幾行。用文字編輯器刪掉不需要的內容，重試一次。',
    'Git did not run. {0} is larger than {1} MB. StarBench does not inspect files this large. This type of file usually has only a few lines. Remove unnecessary content with a text editor and try again.'
  ],
  [
    '没有运行 git：这个仓库的设置文件（{0}）里的内容太大了，名字太长或者设置太多，没法让 git 全部列出来。用文本编辑器删掉不需要的内容，再试一次。',
    '沒有執行 git：這個儲存庫的設定檔（{0}）裡的內容太大了，名稱太長或者設定太多，沒法讓 git 全部列出來。用文字編輯器刪掉不需要的內容，重試一次。',
    'Git did not run. The repository configuration file ({0}) contains names that are too long or too many settings for Git to list in full. Remove unnecessary content with a text editor and try again.'
  ],
  [
    '没有运行 git：这个仓库的 .git 里有链接，它们指向的文件夹太多，应用没法全部检查（其中一个是 {0}）。让链接只指向属于这个仓库的内容，或者只删链接本身、不要删它们指向的内容，再试一次。{1}',
    '沒有執行 git：這個儲存庫的 .git 裡有連結，它們指向的資料夾太多，應用程式沒法全部檢查（其中一個是 {0}）。讓連結只指向屬於這個儲存庫的內容，或者只刪連結本身、不要刪它們指向的內容，重試一次。{1}',
    'Git did not run. Links in this repository’s .git point to more folders than StarBench can inspect. One of them is {0}. Make the links point only to this repository’s contents, or delete just the links and keep their targets intact. Then try again. {1}'
  ],
  [
    '没有运行 git：这个仓库的设置文件（{0}）{1}写得不对，git 读不了。用文本编辑器改好，再试一次。',
    '沒有執行 git：這個儲存庫的設定檔（{0}）{1}寫得不對，git 讀不了。用文字編輯器改好，重試一次。',
    'Git did not run. The repository configuration file ({0}) has a syntax error {1} and Git cannot read it. Correct it with a text editor and try again.'
  ],
  ['第 {0} 行', '第 {0} 行', 'on line {0}'],
  ['有的地方', '有的地方', 'at an unknown location'],
  [
    '暂时读不到 {0}，所以没有运行 git。可能有别的程序正在使用它，稍后再试一次。如果一直这样，看看你有没有读取它的权限。',
    '暫時讀不到 {0}，所以沒有執行 git。可能有別的程式正在使用它，稍後重試一次。如果一直這樣，看看你有沒有讀取它的權限。',
    'Git did not run because {0} could not be read. Another program may be using it. Try again later. If this persists, check that you have permission to read it.'
  ],
  [
    '没有运行 git：{0} 里的内容一直在变，每次检查完又变了，可能有别的程序正在这个仓库里工作。等它做完，再试一次。',
    '沒有執行 git：{0} 裡的內容一直在變，每次檢查完又變了，可能有別的程式正在這個儲存庫中工作。等它做完，重試一次。',
    'Git did not run. The contents of {0} changed after each check. Another program may be working in this repository. Wait for it to finish and try again.'
  ],
  [
    '没有运行 git：{0} 里有名字以点或空格结尾。Windows 会把它当成去掉之后的名字，git 用的就会是另一个文件夹。给它改个名字，再试一次。',
    '沒有執行 git：{0} 裡有名稱以點或空格結尾。Windows 會把它當成去掉之後的名稱，git 用的就會是另一個資料夾。給它改個名稱，重試一次。',
    'Git did not run. A name in {0} ends in a dot or space. Windows strips the trailing character, so Git would use a different folder. Rename it and try again.'
  ],
  [
    '没有运行 git：{0} 会让 git 去读别处的文件。这个文件只是用来加快速度的，可以删掉。删掉以后，再试一次。{1}',
    '沒有執行 git：{0} 會讓 git 去讀別處的檔案。這個檔案只是用來加快速度的，可以刪掉。刪掉以後，重試一次。{1}',
    'Git did not run. {0} would direct Git to read files elsewhere. This file is only a performance aid and can be deleted. Delete it and try again. {1}'
  ],
  [
    '没有运行 git：{0} 列出 git 把分支保存在哪些文件里，而照着它，git 会去读别处的文件。把它恢复成原来的内容（例如用备份），再试一次。{1}',
    '沒有執行 git：{0} 列出 git 把分支儲存在哪些檔案裡，而照著它，git 會去讀別處的檔案。把它還原成原本的內容（例如用備份），重試一次。{1}',
    'Git did not run. {0} lists the files where Git stores branches and would direct Git to read files elsewhere. Restore its original contents, for example from a backup, and try again. {1}'
  ],
  ['git 读不了这个文件，它可能坏了。', 'git 讀不了這個檔案，它可能壞了。', 'Git cannot read this file. It may be damaged.'],
  [
    '里面有一个名字不是这个文件夹里的文件：{0}。git 会照着它去看别处。也可能是这个文件坏了。',
    '裡面有一個名稱不是這個資料夾裡的檔案：{0}。git 會照著它去看別處。也可能是這個檔案壞了。',
    'It contains a name that is not a file in this folder: {0}. Git would follow it elsewhere. The file itself may be damaged.'
  ],
  [
    '没有运行 git：{0} 是 git 的索引，记着文件夹里有哪些文件。{1}把它移到 .git 外面（先留着，不要删），再试一次。文件本身不受影响，只是会显示成全都有改动。重新建好索引之前，应用不会提交或合并；等其他问题都没有了，提交或合并时，应用会告诉你怎么重新建。{2}',
    '沒有執行 git：{0} 是 git 的索引，記著資料夾裡有哪些檔案。{1}把它移到 .git 外面（先留著，不要刪），重試一次。檔案本身不受影響，只是會顯示成全都有改動。重新建好索引之前，應用程式不會提交或合併；等其他問題都沒有了，提交或合併時，應用程式會告訴你怎麼重新建。{2}',
    'Git did not run. {0} is the index where Git records the files in this folder. {1} Move the index outside .git, keep it, and try again. The files themselves are unaffected, but they will all appear changed. StarBench will not commit or merge until you rebuild the index. Once the other issues are resolved, StarBench will explain how to rebuild it when you next try to commit or merge. {2}'
  ],
  [
    '没有运行 git：{0} 是 git 的索引，记着文件夹里有哪些文件。里面有一个文件夹的名字不是 UTF-8：{1}。旧仓库里的 GBK 名字就是这样。Windows 上的 git 会把它换成别的名字，应用看不出它会去哪个文件夹。清楚这个仓库来历的话，用 git 把这样的文件夹改成 UTF-8 的名字并提交，再试一次。要删除一个 worktree 的会话，先把还需要的文件复制出来，自己删除那个 worktree 的文件夹，再在应用里删除会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。不清楚来历的话，不要在里面运行 git。',
    '沒有執行 git：{0} 是 git 的索引，記著資料夾裡有哪些檔案。裡面有一個資料夾的名稱不是 UTF-8：{1}。舊儲存庫中的 GBK 名稱就是這樣。Windows 上的 git 會把它換成別的名稱，應用程式看不出它會去哪個資料夾。清楚這個儲存庫來歷的話，用 git 把這樣的資料夾改成 UTF-8 的名稱並提交，重試一次。要刪除一個 worktree 的對話，先把還需要的檔案複製出來，自己刪除那個 worktree 的資料夾，再在應用程式裡刪除對話。已經提交到它的 git 分支上的改動不受影響，還沒合併的話，刪除對話時會先問你。不清楚來歷的話，不要在裡面執行 git。',
    'Git did not run. {0} is the index where Git records the files in this folder. It contains a folder name that is not UTF-8: {1}. Old repositories with GBK names can have this problem. Git for Windows substitutes another name, so StarBench cannot tell which folder it would use. If you know where this repository came from, rename such folders to UTF-8 names with Git, commit the changes, and try again. To delete a worktree’s conversation, first copy out the files you still need, delete the worktree folder yourself, then delete the conversation in StarBench. Changes committed to its branch are unaffected. If they have not been merged, StarBench will ask before deleting the conversation. If you do not know where this repository came from, do not run git there.'
  ],
  [
    '没有运行 git：应用要先检查索引里的内容，而这个版本的 git 太旧，查不了。安装新版的 Git（2.35 或更新的版本），重新启动应用，再试一次。',
    '沒有執行 git：應用程式要先檢查索引裡的內容，而這個版本的 git 太舊，查不了。安裝新版的 Git（2.35 或更新的版本），重新啟動應用程式，重試一次。',
    'Git did not run. StarBench needs to inspect the index first, but this Git version is too old to do that. Install Git 2.35 or later, restart StarBench, and try again.'
  ],
  [
    '没有运行 git：这个仓库的设置文件（{0}）里写的程序（过滤器、合并驱动）太多，应用没法全部换掉。用文本编辑器删掉不需要的，再试一次。{1}',
    '沒有執行 git：這個儲存庫的設定檔（{0}）裡寫的程式（篩選器、合併驅動程式）太多，應用程式沒法全部換掉。用文字編輯器刪掉不需要的，重試一次。{1}',
    'Git did not run. The repository configuration file ({0}) names more programs (filters and merge drivers) than StarBench can override. Remove any you do not need with a text editor and try again. {1}'
  ],
  ['它会让 git 运行设置里写的程序。', '它會讓 git 執行設定裡寫的程式。', 'This would make Git run the program named in the configuration.'],
  ['它会让 Git LFS 运行设置里写的程序。', '它會讓 Git LFS 執行設定裡寫的程式。', 'This would make Git LFS run the program named in the configuration.'],
  [
    '它会让 git 再去读另一个设置文件，而应用不检查那个文件。',
    '它會讓 git 再去讀另一個設定檔，而應用程式不檢查那個檔案。',
    'This would make Git read another configuration file that StarBench does not inspect.'
  ],
  [
    '它会让 git 或 Git LFS 去读写别处的文件。',
    '它會讓 git 或 Git LFS 去讀寫別處的檔案。',
    'This would make Git or Git LFS read or write files elsewhere.'
  ],
  [
    '应用会给 Git LFS 一个连不上的地址，让它不联网，而这一项会把它换成别的地址。',
    '應用程式會給 Git LFS 一個連不上的位址，讓它不連網，而這一項會把它換成別的位址。',
    'StarBench gives Git LFS an unreachable address to keep it offline. This setting would replace it with another address.'
  ],
  [
    '它会去掉应用给 git 加的限制，git 就会运行这个仓库自己的程序。',
    '它會去掉應用程式給 git 加的限制，git 就會執行這個儲存庫自己的程式。',
    'This would remove a restriction StarBench sets for Git, and Git would then run the repository’s own programs.'
  ],
  [
    '它会让 git 运行设置里写的程序，而它的名字里有特殊字符，应用没法把它换掉。',
    '它會讓 git 執行設定裡寫的程式，而它的名稱裡有特殊字元，應用程式沒法把它換掉。',
    'This would make Git run the program named in the configuration. The setting’s name contains special characters, so StarBench cannot override it.'
  ],
  [
    'git 或者它启动的程序会去读这里写的文件，而那个文件在别的电脑上，或者看不出在哪里。可以改成这台电脑上的文件，写完整路径。',
    'git 或者它啟動的程式會去讀這裡寫的檔案，而那個檔案在別的電腦上，或者看不出在哪裡。可以改成這台電腦上的檔案，寫完整路徑。',
    'Git or a program it starts would read the file specified here. That file is on another computer, or its location is unknown. You can specify a file on this computer using its full path.'
  ],
  [
    'git 或者它启动的程序会去读这里写的文件。这里写的是相对路径，或者文件在仓库的文件夹里面，或者要经过那里才能找到，而 git 运行的时候，那里可能换成别的内容，例如指向别的电脑的链接。还要用这个文件的话，把它移到仓库外面，这里改写完整路径，或者以 ~/ 开头的路径。',
    'git 或者它啟動的程式會去讀這裡寫的檔案。這裡寫的是相對路徑，或者檔案在儲存庫的資料夾裡面，或者要經過那裡才能找到，而 git 執行的時候，那裡可能換成別的內容，例如指向別的電腦的連結。還要用這個檔案的話，把它移到儲存庫外面，這裡改寫完整路徑，或者以 ~/ 開頭的路徑。',
    'Git or a program it starts would read the file specified here. Its path is relative, lies inside the repository, or passes through it. When Git runs, something on that path could have been replaced, for example with a link to another computer. If you need this file, move it outside the repository and specify its full path or a path starting with ~/.'
  ],
  [
    'git 没有这种签名方式，只能写 openpgp、x509 或 ssh，而且都要小写。',
    'git 沒有這種簽名方式，只能寫 openpgp、x509 或 ssh，而且都要小寫。',
    'Git does not support this signing format. Use openpgp, x509, or ssh, all in lowercase.'
  ],
  [
    '你自己的设置里有同名的过滤器，但没有这一项。加上这一项，git 可能就不再运行你的过滤器，文件会原样提交；如果过滤器是用来加密的，提交的就会是明文。',
    '你自己的設定裡有同名的篩選器，但沒有這一項。加上這一項，git 可能就不再執行你的篩選器，檔案會原樣提交；如果篩選器是用來加密的，提交的就會是明文。',
    'Your own configuration has a filter with the same name but lacks this setting. Adding it could stop Git from running your filter. Files would be committed as they are, in plaintext if the filter normally encrypts them.'
  ],
  [
    '它会让 git 从某个提交里读文件的属性，不看文件夹里现在的 .gitattributes。这样，本来要用过滤器的文件可能就不用了，会原样提交；如果过滤器是用来加密的，提交的就会是明文。',
    '它會讓 git 從某個提交裡讀檔案的屬性，不看資料夾裡現在的 .gitattributes。這樣，本來要用篩選器的檔案可能就不用了，會原樣提交；如果篩選器是用來加密的，提交的就會是明文。',
    'This would make Git read file attributes from a commit and ignore the folder’s current .gitattributes. Files that normally use a filter could then be committed as they are, in plaintext if the filter normally encrypts them.'
  ],
  [
    '它会改变 git 的合并方式，和应用的做法不一样，可能会丢掉改动。',
    '它會改變 git 的合併方式，和應用程式的做法不一樣，可能會丟掉改動。',
    'This changes how Git merges. It differs from the merge behavior StarBench expects and could cause changes to be lost.'
  ],
  [
    'Git LFS 会一行一行地读设置，所以在它看来，这里是另一个设置，或者夹带了另一个设置，而那可以是任何内容。',
    'Git LFS 會一行一行地讀設定，所以在它看來，這裡是另一個設定，或者夾帶了另一個設定，而那可以是任何內容。',
    'Git LFS reads configuration one line at a time. It would interpret this as a different setting or as containing an extra setting, which could contain anything.'
  ],
  [
    '应用给 git 指定了别的值，但 git 仍然会用这里写的。',
    '應用程式給 git 指定了別的值，但 git 仍然會用這裡寫的。',
    'StarBench specifies a different value for Git, but Git would still use the value written here.'
  ],
  [
    '它不在应用确认过没有问题的设置里，有可能让 git 运行程序，或者读写别处的文件。',
    '它不在應用程式確認過沒有問題的設定裡，有可能讓 git 執行程式，或者讀寫別處的檔案。',
    'StarBench has not verified that this setting is safe. It could make Git run a program or read or write files elsewhere.'
  ],
  [
    '没有运行 git：这个仓库的设置文件（{0}）里有 {1}。这是仓库自带的过滤器，而你自己的设置里没有同名的，所以应用不会运行它。不用它的话，要由它处理的文件会原样提交；如果它是用来加密的，提交的就会是明文。所以应用不在这个仓库里运行 git，也不能用 worktree。如果它来自你自己安装的工具，可以改用那个工具的全局安装方式，再试一次；不要把这里写的命令抄到你自己的设置里。只有确定没有文件还需要它，才可以从这个文件里删掉它。要删除 worktree 的会话，先把还需要的文件复制出来，自己删除 worktree 的文件夹，再删除会话；它的 git 分支会留在仓库里。不清楚这个仓库是从哪里来的话，就先不要用它，也不要自己在里面运行 git（git status 也一样），git 会运行它。',
    '沒有執行 git：這個儲存庫的設定檔（{0}）裡有 {1}。這是儲存庫附帶的篩選器，而你自己的設定裡沒有同名的，所以應用程式不會執行它。不用它的話，要由它處理的檔案會原樣提交；如果它是用來加密的，提交的就會是明文。所以應用程式不在這個儲存庫中執行 git，也不能用 worktree。如果它來自你自己安裝的工具，可以改用那個工具的全域安裝方式，重試一次；不要把這裡寫的指令抄到你自己的設定裡。只有確定沒有檔案還需要它，才可以從這個檔案裡刪掉它。要刪除 worktree 的對話，先把還需要的檔案複製出來，自己刪除 worktree 的資料夾，再刪除對話；它的 git 分支會留在儲存庫中。不清楚這個儲存庫是從哪裡來的話，就先不要用它，也不要自己在裡面執行 git（git status 也一樣），git 會執行它。',
    'Git did not run. The repository configuration file ({0}) contains {1}, a filter supplied by the repository. Your own configuration has no filter with that name, so StarBench will not run it. Without the filter, its files would be committed as they are, in plaintext if it normally encrypts them. StarBench therefore cannot run Git or use worktrees in this repository. If the filter comes from a tool you installed, use that tool’s global installation option and try again. Do not copy the commands from this file into your own configuration. Remove the filter from this file only if you are sure no files still need it. To delete a worktree’s conversation, first copy out any files you still need, delete the worktree folder yourself, then delete the conversation. Its Git branch will remain in the repository. If you do not know where the repository came from, do not use it or run git in it yourself. Even git status would run the filter.'
  ],
  [
    '没有运行 git：这个仓库的设置文件（{0}）里有 {1}。{2}不需要它的话，用文本编辑器把它从这个文件里删掉，再试一次。{3}{4}',
    '沒有執行 git：這個儲存庫的設定檔（{0}）裡有 {1}。{2}不需要它的話，用文字編輯器把它從這個檔案裡刪掉，重試一次。{3}{4}',
    'Git did not run. The repository configuration file ({0}) contains {1}. {2} If you do not need this setting, remove it from that file with a text editor and try again. {3}{4}'
  ],
  [
    '如果它来自你自己安装的工具，就改用那个工具的全局安装方式。',
    '如果它來自你自己安裝的工具，就改用那個工具的全域安裝方式。',
    'If it comes from a tool you installed, use that tool’s global installation option. '
  ],
  [
    'git 没有把 {0} 当作一个 worktree：仓库里给它保存的记录（{1}）不见了、不完整，或者里面有文件暂时被别的程序占用。先稍后再试一次。还是这样的话：如果是移走了，放回去就能恢复；如果不再需要这个 worktree，先把还需要的文件复制出来，自己删除它的文件夹，再在应用里删除它的会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。应用不让 git 再去找别的仓库，所以这一步什么都没做。',
    'git 沒有把 {0} 當作一個 worktree：儲存庫中給它儲存的紀錄（{1}）不見了、不完整，或者裡面有檔案暫時被別的程式佔用。先稍後重試一次。還是這樣的話：如果是移走了，放回去就能還原；如果不再需要這個 worktree，先把還需要的檔案複製出來，自己刪除它的資料夾，再在應用程式裡刪除它的對話。已經提交到它的 git 分支上的改動不受影響，還沒合併的話，刪除對話時會先問你。應用程式不讓 git 再去找別的儲存庫，所以這一步什麼都沒做。',
    'Git did not recognize {0} as a worktree. Its record in the repository ({1}) is missing or incomplete, or another program has one of its files open right now. Try again later first. If this persists and the record was moved, put it back to restore the worktree. If you no longer need the worktree, first copy out the files you still need, delete its folder yourself, then delete its conversation in StarBench. Changes committed to its branch are unaffected. If they have not been merged, StarBench will ask before deleting the conversation. StarBench prevented Git from looking for another repository, so this step made no changes.'
  ],
  [
    'git 没有把 {0} 当作一个仓库：里面的 .git 不完整、已经损坏，或者里面有文件暂时被别的程序占用。应用不让 git 再去找别的仓库，所以这一步什么都没做。稍后再试一次；还是这样的话，再检查这个 .git。',
    'git 沒有把 {0} 當作一個儲存庫：裡面的 .git 不完整、已經損壞，或者裡面有檔案暫時被別的程式佔用。應用程式不讓 git 再去找別的儲存庫，所以這一步什麼都沒做。稍後重試一次；還是這樣的話，再檢查這個 .git。',
    'Git did not recognize {0} as a repository. Its .git is incomplete or damaged, or another program has one of its files open right now. StarBench prevented Git from looking for another repository, so this step made no changes. Try again later. If this persists, check that .git folder.'
  ],
  [
    '没有运行 git：这个仓库有一条 worktree 记录（{0}），里面写的位置在别的电脑上，或者看不出在哪里：{1}。git 会去看每个 worktree 还在不在，也就会连接那台电脑。想在应用里用这个仓库，先把这条记录的文件夹移到 .git 外面，再试一次。移走以后，那个 worktree 就不能用 git，把记录放回原处就能恢复。不清楚这条记录是怎么来的话，也不要自己在这个仓库里运行 git，git 一样可能去连接那台电脑。',
    '沒有執行 git：這個儲存庫有一條 worktree 紀錄（{0}），裡面寫的位置在別的電腦上，或者看不出在哪裡：{1}。git 會去看每個 worktree 還在不在，也就會連線那台電腦。想在應用程式裡用這個儲存庫，先把這條紀錄的資料夾移到 .git 外面，重試一次。移走以後，那個 worktree 就不能用 git，把紀錄放回原處就能還原。不清楚這條紀錄是怎麼來的話，也不要自己在這個儲存庫中執行 git，git 一樣可能去連線那台電腦。',
    'Git did not run. A worktree record in this repository ({0}) names a location on another computer or one that StarBench cannot identify: {1}. Git checks whether each worktree still exists and would connect to that computer. To use the repository in StarBench, move this record’s folder outside .git and try again. Git will not work in that worktree until you put the record back. If you do not know where the record came from, do not run git in this repository yourself. It could still connect to that computer.'
  ],
  [
    '这一步没有完成。这个仓库是部分克隆（git clone --filter），要用到的一些内容还没有下载，而应用运行的 git 不联网。清楚这个仓库来历的话，在它的文件夹里打开终端，运行 git fetch --refetch --no-filter 把内容全部下载下来（可能很大），再试一次。',
    '這一步沒有完成。這個儲存庫是部分複製（git clone --filter），要用到的一些內容還沒有下載，而應用程式執行的 git 不連網。清楚這個儲存庫來歷的話，在它的資料夾裡開啟終端機，執行 git fetch --refetch --no-filter 把內容全部下載下來（可能很大），重試一次。',
    'This step could not finish. The repository is a partial clone (git clone --filter) and required contents have not yet been downloaded. StarBench runs Git offline. If you know where the repository came from, open a terminal in its folder and run git fetch --refetch --no-filter to download everything. The download may be large. Then try again.'
  ],
  [
    'git 不信任这个仓库：它的文件夹属于这台电脑的另一个用户，或者在不记录所有者的磁盘上（exFAT、网络盘）。如果这个仓库确实是你的，在终端里运行下面这条命令，然后再试一次：\n{0}',
    'git 不信任這個儲存庫：它的資料夾屬於這台電腦的另一個使用者，或者在不紀錄所有者的磁碟上（exFAT、網路盤）。如果這個儲存庫確實是你的，在終端機裡執行下面這條指令，然後重試一次：\n{0}',
    'Git does not trust this repository. Its folder belongs to another user on this computer or the drive does not record ownership, as with exFAT or some network drives. If this is your repository, run the following command in a terminal, then try again:\n{0}'
  ],
  [
    '这个文件夹不是这个仓库的 worktree：里面没有 git 写的那个 .git 文件，或者这个文件指向的不是本仓库，或者要经过一个链接才能到它那里，所以不在里面运行 git。',
    '這個資料夾不是這個儲存庫的 worktree：裡面沒有 git 寫的那個 .git 檔案，或者這個檔案指向的不是本儲存庫，或者要經過一個連結才能到它那裡，所以不在裡面執行 git。',
    'Git did not run here. This folder is not a worktree of this repository. Its Git-created .git file is missing, points to a different repository, or can only be reached through a link.'
  ],
  [
    'git 只在仓库自己的文件夹里，或者 StarBench 在它里面建的 worktree 里运行。',
    'git 只在儲存庫自己的資料夾裡，或者 StarBench 在它裡面建的 worktree 裡執行。',
    'Git runs only in the repository’s own folder or in a worktree that StarBench created inside it.'
  ],
  [
    '这个仓库里现在不能运行 git：你还没有允许，或者在设置里收回了允许。在输入框上面那条栏里重新允许运行 git，再试一次。',
    '這個儲存庫中現在不能執行 git：你還沒有允許，或者在設定裡收回了允許。在輸入框上面那條欄裡重新允許執行 git，重試一次。',
    'Git cannot run in this repository. You have not allowed it or you withdrew permission in Settings. Allow Git again in the bar above the message box and try again.'
  ],
  [
    '没有运行 git：这个仓库有一个 worktree，去它那里（{0}）的路上有一个链接，指向别的电脑，或者看不出指向哪里。git 会去看每个 worktree 的位置，也就会连过去。把这个链接改名，或者只删链接本身、不要删它指向的内容，再试一次。',
    '沒有執行 git：這個儲存庫有一個 worktree，去它那裡（{0}）的路上有一個連結，指向別的電腦，或者看不出指向哪裡。git 會去看每個 worktree 的位置，也就會連過去。把這個連結改名，或者只刪連結本身、不要刪它指向的內容，重試一次。',
    'Git did not run. A link on the path to a worktree in this repository ({0}) points to another computer or has an unknown destination. Git checks the location of every worktree and would connect there. Rename the link, or remove only the link and keep its target intact. Then try again.'
  ],
  [
    '应用会告诉 git，钩子在一个空文件里，这样仓库自己的钩子就不会运行。现在那里不是空文件，所以没有运行 git。看一下里面是什么，不需要就删掉，再试一次：{0}',
    '應用程式會告訴 git，掛鉤在一個空檔案裡，這樣儲存庫自己的掛鉤就不會執行。現在那裡不是空檔案，所以沒有執行 git。看一下裡面是什麼，不需要就刪掉，重試一次：{0}',
    'StarBench points Git to an empty file for hooks so the repository’s own hooks do not run. What is there now is not an empty file, so Git did not run. Look at what is in it, delete it if you do not need it, and try again: {0}'
  ],
  [
    '应用会让 git 在一个空文件夹里读设置。现在那里不是空的普通文件夹（可能是链接，或者里面放了东西），所以没有运行 git。看一下里面是什么，不需要就删掉，再试一次：{0}',
    '應用程式會讓 git 在一個空資料夾裡讀取設定。現在那裡不是空的一般資料夾（可能是連結，或者裡面放了東西），所以沒有執行 git。看一下裡面是什麼，不需要就刪掉，重試一次：{0}',
    'StarBench has Git read settings in an empty folder of its own. What is there now is not an empty ordinary folder (it may be a link, or something was put in it), so Git did not run. Look at what is there, delete it if you do not need it, and try again: {0}'
  ],
  [
    '还什么都没删：{0}的 worktree 也叫「{1}」，但去 {2} 的路上有一个链接，看不出通向哪里，所以不知道它们用的是不是同一个 worktree。先删除那个会话，或者去掉那个链接，再删除一次。',
    '還什麼都沒刪：{0}的 worktree 也叫「{1}」，但去 {2} 的路上有一個連結，看不出通往哪裡，所以不知道它們用的是不是同一個 worktree。先刪除那個對話，或者去掉那個連結，再刪除一次。',
    'Nothing was deleted. The worktree for {0} is also named “{1}”, but a link on the path to {2} has an unknown destination. StarBench cannot tell whether they use the same worktree. Delete that conversation or remove the link, then try deleting again.'
  ],
  [
    '还什么都没删：有一个会话的文件现在读不出来（{0}），看不出那个会话是不是也在用 worktree「{1}」。稍后再试一次；如果还是不行，把这个文件移到别处，再删除。',
    '還什麼都沒刪：有一個對話的檔案現在讀不出來（{0}），看不出那個對話是不是也在用 worktree「{1}」。稍後重試一次；如果還是不行，把這個檔案移到別處，再刪除。',
    'Nothing was deleted. A conversation file ({0}) cannot be read, so StarBench cannot tell whether that conversation also uses worktree “{1}”. Try again later. If this persists, move the file elsewhere, then try deleting again.'
  ],
  [
    '这个仓库还没有任何提交，而 worktree 要从一个提交出发。先在仓库里提交一次，再试。',
    '這個儲存庫還沒有任何提交，而 worktree 要從一個提交出發。先在儲存庫中提交一次，重試。',
    'This repository has no commits yet. A worktree must start from a commit. Make a commit in the repository and try again.'
  ],
  [
    'git 在这个仓库里没有找到提交，而 worktree 要从一个提交出发。可能是仓库还没有任何提交，也可能是主文件夹所在的 git 分支暂时读不到，比如有别的程序正开着它的文件。还没有提交的话，先在仓库里提交一次；不是的话，稍后再试一次。',
    'git 在這個儲存庫中沒有找到提交，而 worktree 要從一個提交出發。可能是儲存庫還沒有任何提交，也可能是主資料夾所在的 git 分支暫時讀不到，例如有別的程式正開著它的檔案。還沒有提交的話，先在儲存庫中提交一次；不是的話，稍後重試一次。',
    'Git found no commit in this repository, and a worktree must start from a commit. Either the repository has no commits yet, or the git branch of the main folder cannot be read right now, for example because another program has its file open. If there are no commits yet, make a commit in the repository. Otherwise, try again later.'
  ],
  [
    '暂时读不到主文件夹所在的 git 分支，所以没有建 worktree：有别的程序正开着仓库 .git 文件夹里的文件。稍后再试一次。',
    '暫時讀不到主資料夾所在的 git 分支，所以沒有建 worktree：有別的程式正開著儲存庫 .git 資料夾裡的檔案。稍後重試一次。',
    'The git branch of the main folder cannot be read right now, so no worktree was created: another program has a file in the .git folder of the repository open. Try again later.'
  ],
  [
    '没能确认这个 worktree 有没有被锁住，所以还什么都没删。可能有别的程序正占用着仓库 .git 文件夹里的文件，稍后再试一次。{0}',
    '沒能確認這個 worktree 有沒有被鎖住，所以還什麼都沒刪。可能有別的程式正佔用著儲存庫 .git 資料夾裡的檔案，稍後重試一次。{0}',
    'Nothing was deleted because StarBench could not confirm whether this worktree is locked. Another program may be using files in the repository’s .git folder. Try again later.{0}'
  ],
  ['\ngit 的原话：{0}', '\ngit 的原文：{0}', '\nGit reported: {0}'],
  [
    '没能解开这个 worktree 的锁，所以还什么都没删。稍后再试一次；如果还是不行，在仓库的文件夹里打开终端，运行下面这条命令解锁，再删除这个会话：\ngit worktree unlock "{0}"{1}',
    '沒能解開這個 worktree 的鎖，所以還什麼都沒刪。稍後重試一次；如果還是不行，在儲存庫的資料夾裡開啟終端機，執行下面這條指令解鎖，再刪除這個對話：\ngit worktree unlock "{0}"{1}',
    'Nothing was deleted because StarBench could not unlock this worktree. Try again later. If it still fails, open a terminal in the repository folder, run this command to unlock it, then delete the conversation:\ngit worktree unlock "{0}"{1}'
  ],
  [
    'worktree 的文件夹没有删完：删除的时候，{0} 换成了别的文件夹或链接，应用没有进去删。有些文件可能已经删掉了，提交过的内容还能从 git 找回。看一下那里现在是什么，再删除一次。',
    'worktree 的資料夾沒有刪完：刪除的時候，{0} 換成了別的資料夾或連結，應用程式沒有進去刪。有些檔案可能已經刪掉了，提交過的內容還能從 git 找回。看一下那裡現在是什麼，再刪除一次。',
    'The worktree folder was only partly deleted. During deletion, {0} was replaced by a different folder or link. StarBench did not enter it. Some files may already be gone. Committed contents can still be recovered from Git. Check what is there now and try deleting again.'
  ],
  [
    'worktree 的文件夹没有删完：里面有文件被别的程序开着，有程序正在里面运行，或者应用没有权限（{0}）。有些文件可能已经删掉了，提交过的内容还能从 git 找回。关掉那个程序，或者改好权限，再删除一次。',
    'worktree 的資料夾沒有刪完：裡面有檔案被別的程式開著，有程式正在裡面執行，或者應用程式沒有權限（{0}）。有些檔案可能已經刪掉了，提交過的內容還能從 git 找回。關掉那個程式，或者改好權限，再刪除一次。',
    'The worktree folder was only partly deleted. Another program has a file open, a program is running there, or StarBench lacks permission ({0}). Some files may already be gone. Committed contents can still be recovered from Git. Close the program or correct the permissions, then try deleting again.'
  ],
  [
    '还什么都没删：检查的时候，worktree 的文件夹（{0}）换成了另一个。看一下那里现在是什么，再删除一次。',
    '還什麼都沒刪：檢查的時候，worktree 的資料夾（{0}）換成了另一個。看一下那裡現在是什麼，再刪除一次。',
    'Nothing was deleted. The worktree folder ({0}) was replaced with a different folder during the check. Check what is there now and try deleting again.'
  ],
  [
    '找不到这个仓库（{0}）。它可能被删掉、改了名字或者移走了，也可能是所在的磁盘或网络位置连不上。',
    '找不到這個儲存庫（{0}）。它可能被刪掉、改了名稱或者移走了，也可能是所在的磁碟或網路位置連不上。',
    'StarBench could not find this repository ({0}). It may have been deleted, renamed, or moved, or its disk or network location may be unavailable.'
  ],
  [
    '这个仓库（{0}）已经不是原来的 git 仓库了：里面的 .git 被删掉或移走了，或者那里换成了别的文件夹。所以没有在那里运行 git，以免它找到外层的另一个仓库，动到那个仓库。',
    '這個儲存庫（{0}）已經不是原本的 git 儲存庫了：裡面的 .git 被刪掉或移走了，或者那裡換成了別的資料夾。所以沒有在那裡執行 git，以免它找到外層的另一個儲存庫，動到那個儲存庫。',
    '{0} is no longer the original Git repository. Its .git was removed or moved, or the folder was replaced. StarBench did not run Git there because Git might find and change a repository in a parent folder.'
  ],
  [
    '去这个仓库（{0}）的路上有链接，而你还没有信任它现在通向的位置（后来加上或改过的链接也算），所以应用不在那里读取、修改或运行任何东西。在这个会话里发一条消息，就会让你看到它的实际位置，再问你是否信任。',
    '去這個儲存庫（{0}）的路上有連結，而你還沒有信任它現在通往的位置（後來加上或改過的連結也算），所以應用程式不在那裡讀取、修改或執行任何東西。在這個對話裡發一條訊息，就會讓你看到它的實際位置，再問你是否信任。',
    'A link on the path to this repository ({0}) leads to a location you have not trusted. This includes links added or changed later. StarBench will not read, modify, or run anything there. Send a message in this conversation to see the actual location and decide whether to trust it.'
  ],
  [
    '没有建这个 worktree：{0} 是一个链接{1}。照着建，worktree 会建到它指向的地方，而不是仓库里。把这个链接改名，或者只删链接本身、不要删它指向的内容，再试一次。',
    '沒有建這個 worktree：{0} 是一個連結{1}。照著建，worktree 會建到它指向的地方，而不是儲存庫中。把這個連結改名，或者只刪連結本身、不要刪它指向的內容，重試一次。',
    'The worktree was not created. {0} is a link{1}. Creating the worktree there would put it at the link’s target, outside the repository. Rename the link or remove only the link, keeping its target intact. Then try again.'
  ],
  ['，指向 {0}', '，指向 {0}', ' to {0}'],
  [
    '没有建这个 worktree：git 还记着这个位置上以前的一个 worktree（{0}），它的文件夹已经不在了。换一个名字；如果确定不再需要以前那个，在仓库的文件夹里打开终端，运行下面这条命令让 git 忘掉它，再试一次：\ngit worktree remove "{1}"',
    '沒有建這個 worktree：git 還記著這個位置上以前的一個 worktree（{0}），它的資料夾已經不在了。換一個名稱；如果確定不再需要以前那個，在儲存庫的資料夾裡開啟終端機，執行下面這條指令讓 git 忘掉它，重試一次：\ngit worktree remove "{1}"',
    'The worktree was not created. Git still has a record of an earlier worktree here ({0}), although its folder is gone. Choose a different name. If you are sure you no longer need the previous worktree, open a terminal in the repository folder, run the following command to remove its record, and try again:\ngit worktree remove "{1}"'
  ],
  [
    '没有建这个 worktree：{0} 已经存在，但它不是文件夹。把它删掉或改名，再试一次。',
    '沒有建這個 worktree：{0} 已經存在，但它不是資料夾。把它刪掉或改名，重試一次。',
    'The worktree was not created. {0} already exists and is not a folder. Delete or rename it and try again.'
  ],
  [
    '没有建这个 worktree：{0} 是一个链接{1}。.git 里的 info/exclude 要有 {2} 这一行，git 才不会去管放 worktree 的文件夹。应用不会顺着链接去改文件，因为那边的文件可能是别处在用的。请你自己在那个文件里加上这一行，再试一次。',
    '沒有建這個 worktree：{0} 是一個連結{1}。.git 裡的 info/exclude 要有 {2} 這一行，git 才不會去管放 worktree 的資料夾。應用程式不會順著連結去改檔案，因為那邊的檔案可能是別處在用的。請你自己在那個檔案裡加上這一行，重試一次。',
    'The worktree was not created. {0} is a link{1}. The info/exclude file in .git needs the line {2} so Git ignores the folder that contains the worktrees. StarBench does not edit through a link because the target file may be used elsewhere. Add the line to that file yourself and try again.'
  ],
  [
    '没有建这个 worktree：{0} 还有别的名字（硬链接）。它里面要有 {1} 这一行，git 才不会去管放 worktree 的文件夹。应用不会去改有别的名字的文件：改了它，别的名字下看到的也跟着变，那可能是别处在用的。请你自己在这个文件里加上这一行，再试一次。',
    '沒有建這個 worktree：{0} 還有別的名稱（硬連結）。它裡面要有 {1} 這一行，git 才不會去管放 worktree 的資料夾。應用程式不會去改有別的名稱的檔案：改了它，別的名稱下看到的也跟著變，那可能是別處在用的。請你自己在這個檔案裡加上這一行，重試一次。',
    'The worktree was not created. {0} has another name as well (a hard link). It needs the line {1} so Git ignores the folder that contains the worktrees. StarBench does not edit a file that has other names because the change would show under those names too, where the file may be used by something else. Add the line to the file yourself and try again.'
  ],
  [
    '没有建这个 worktree：{0} 里要有 {1} 这一行，git 才不会去管放 worktree 的文件夹，但应用没能读取或写入这个文件。它可能是只读的，正被别的程序使用，或者那里不是一个文件。处理好，或者自己加上这一行，再试一次。',
    '沒有建這個 worktree：{0} 裡要有 {1} 這一行，git 才不會去管放 worktree 的資料夾，但應用程式沒能讀取或寫入這個檔案。它可能是唯讀的，正被別的程式使用，或者那裡不是一個檔案。處理好，或者自己加上這一行，重試一次。',
    'The worktree was not created. {0} needs the line {1} so Git ignores the folder that contains the worktrees, but StarBench could not read or write the file. It may be read-only, in use by another program, or not a file. Resolve the issue or add the line yourself, then try again.'
  ],
  [
    '这一步没有做：{0} 是子模块，也就是另一个仓库，应用不检查它自己的设置，也就不替你处理它的冲突。请你在终端里用 git 处理。',
    '這一步沒有做：{0} 是子模組，也就是另一個儲存庫，應用程式不檢查它自己的設定，也就不替你處理它的衝突。請你在終端機裡用 git 處理。',
    'This step was not performed. {0} is a submodule, a separate repository. StarBench does not check that repository’s configuration and cannot resolve its conflicts for you. Resolve them with Git in a terminal.'
  ],
  [
    '那里还有一次没完成的合并：git reset 会结束这次合并，但文件里的冲突标记还在，应用也不会再提醒。提交之前，先把这些标记处理掉，之后还要再合并一次。',
    '那裡還有一次沒完成的合併：git reset 會結束這次合併，但檔案裡的衝突標記還在，應用程式也不會再提醒。提交之前，先把這些標記處理掉，之後還要再合併一次。',
    ' An unfinished merge is still in progress there. git reset will end the merge, but conflict markers will remain in the files and StarBench will no longer remind you. Resolve the markers before committing. You will need to merge again.'
  ],
  [
    '这一步没有做：{0} 没有索引，也就是 git 记录那里有哪些文件的地方。这时如果提交，已经提交过、又被 git 忽略的文件会被当成删除。在那个文件夹里打开终端，运行 git reset，就会重新建一个索引，文件本身不会变，然后再试一次。已经暂存的内容要重新暂存。如果你用 git update-index --assume-unchanged 或 --skip-worktree 标记过文件，运行 git reset 之后、提交之前要重新标记，不然它们的改动也会被提交。{1}',
    '這一步沒有做：{0} 沒有索引，也就是 git 紀錄那裡有哪些檔案的地方。這時如果提交，已經提交過、又被 git 忽略的檔案會被當成刪除。在那個資料夾裡開啟終端機，執行 git reset，就會重新建一個索引，檔案本身不會變，然後重試一次。已經暫存的內容要重新暫存。如果你用 git update-index --assume-unchanged 或 --skip-worktree 標記過檔案，執行 git reset 之後、提交之前要重新標記，不然它們的改動也會被提交。{1}',
    'This step was not performed. {0} is missing the index where Git records the files in the folder. If you commit now, previously committed files that Git ignores will count as deleted. Open a terminal in that folder and run git reset to rebuild the index, then try again. The files themselves will not change. Stage any previously staged changes again. If you marked files with git update-index --assume-unchanged or --skip-worktree, set those flags again after git reset and before committing, or their changes will also be committed.{1}'
  ],
  [
    '没有并入主文件夹的提交。这些文件标记成了不让 git 检查改动（assume-unchanged，或者检出时设了 core.ignoreStat），它们改过，或者查不出有没有改过：{0}。如果合并失败，git 会把它们恢复成提交里的内容，改动就没了。想提交的，先取消标记（git update-index --no-assume-unchanged 文件名），再提交。不想提交的，先另外保存一份，再把文件恢复成提交里的内容。然后再试一次。',
    '沒有併入主資料夾的提交。這些檔案標記成了不讓 git 檢查改動（assume-unchanged，或者簽出時設了 core.ignoreStat），它們改過，或者查不出有沒有改過：{0}。如果合併失敗，git 會把它們還原成提交裡的內容，改動就沒了。想提交的，先取消標記（git update-index --no-assume-unchanged 檔名），再提交。不想提交的，先另外儲存一份，再把檔案還原成提交裡的內容。然後重試一次。',
    'The main folder’s commits were not merged. These files are marked so Git skips change checks (assume-unchanged, or core.ignoreStat at checkout). They have changed or could not be checked: {0}. If the merge fails, Git will restore their committed contents and your changes will be lost. To commit them, clear the flag first (git update-index --no-assume-unchanged filename), then commit. Otherwise, save a separate copy and restore their committed contents. Then try again.'
  ],
  [' 等，另外还有 {0} 个', ' 等，另外還有 {0} 個', ' and {0} more'],
  [
    '没有并入主文件夹的提交。合并要用到 worktree 里的这些位置，但那里已经有没提交到这个仓库的内容，或者看不出是什么：{0}。末尾带 / 的是整个文件夹。它们大多是被 git 忽略的内容，例如只在这台电脑上用的配置，也可能是子模块的文件夹。合并的话，git 会直接覆盖或删掉它们，不会提示。如果挡着的是链接，git 还可能在它指向的文件夹里写入文件，甚至清空那个文件夹。先把它们移走或改名，再试一次。',
    '沒有併入主資料夾的提交。合併要用到 worktree 裡的這些位置，但那裡已經有沒提交到這個儲存庫的內容，或者看不出是什麼：{0}。末尾帶 / 的是整個資料夾。它們大多是被 git 忽略的內容，例如只在這台電腦上用的設定，也可能是子模組的資料夾。合併的話，git 會直接覆蓋或刪掉它們，不會提示。如果擋著的是連結，git 還可能在它指向的資料夾裡寫入檔案，甚至清空那個資料夾。先把它們移走或改名，重試一次。',
    'The main folder’s commits were not merged. The merge needs these paths in the worktree, but they already contain data not committed to this repository or their contents could not be identified: {0}. A trailing / means the whole folder. These are usually ignored files such as machine-specific settings, but may also be submodule folders. Git would overwrite or delete them without asking. If a link is in the way, Git could also write into the folder it points to, or even empty that folder. Move or rename them first and try again.'
  ],
  [
    '没有提交：暂存改动时读不到 {0}，本该被 git 忽略的文件可能也被加进了暂存区，而且没能全部拿出来。自己提交之前，先用 git status 看看暂存区里有什么。',
    '沒有提交：暫存改動時讀不到 {0}，本該被 git 忽略的檔案可能也被加進了暫存區，而且沒能全部拿出來。自己提交之前，先用 git status 看看暫存區裡有什麼。',
    'Nothing was committed. {0} could not be read while the changes were being staged, so files Git should ignore may have been staged as well, and they could not all be removed from the index. Before committing yourself, run git status to check what is staged.'
  ],
  [
    '没有并入主文件夹的提交。合并要在这些文件夹里新增或删除文件，但它们其实是链接：{0}。{1}再试一次。',
    '沒有併入主資料夾的提交。合併要在這些資料夾裡新增或刪除檔案，但它們其實是連結：{0}。{1}重試一次。',
    'The main folder’s commits were not merged. The merge needs to add or delete files in these folders, but they are links: {0}. {1}Try again.'
  ],
  [
    '这一步没有做：要给 {0} 选定保留哪一边，但 {1} 已经不是原来的文件或文件夹了。它可能是链接、同名的文件或文件夹，也可能看不出是什么。选定的话，git 可能会把它连同里面的内容一起删掉；如果它是链接，还可能清空它指向的文件夹。先把它移走或改名，再选一次。',
    '這一步沒有做：要給 {0} 選定保留哪一邊，但 {1} 已經不是原本的檔案或資料夾了。它可能是連結、同名的檔案或資料夾，也可能看不出是什麼。選定的話，git 可能會把它連同裡面的內容一起刪掉；如果它是連結，還可能清空它指向的資料夾。先把它移走或改名，再選一次。',
    'This step was not performed. You are choosing which side to keep for {0}, but {1} is no longer the original file or folder. It may be a link, a replacement with the same name, or an item StarBench cannot identify. Choosing a side could make Git delete it and everything inside. If it is a link, Git might also empty its target folder. Move or rename it first, then choose again.'
  ],
  [
    '这一步没有做：{0} 在文件夹 {1} 里，而这个文件夹其实是链接。{2}再选一次。',
    '這一步沒有做：{0} 在資料夾 {1} 裡，而這個資料夾其實是連結。{2}再選一次。',
    'This step was not performed. {0} is in folder {1}, which is a link. {2}Choose again.'
  ],
  [
    '没有并入主文件夹的提交。主文件夹和 worktree 都有新的提交，合并之前，应用要先让 git 算出会新增哪些文件，免得覆盖从没提交过的内容，而这个版本的 git 太旧，算不了。安装新版的 Git（2.38 或更新的版本），重新启动应用，再试一次。',
    '沒有併入主資料夾的提交。主資料夾和 worktree 都有新的提交，合併之前，應用程式要先讓 git 算出會新增哪些檔案，免得覆蓋從沒提交過的內容，而這個版本的 git 太舊，算不了。安裝新版的 Git（2.38 或更新的版本），重新啟動應用程式，重試一次。',
    'The main folder’s commits were not merged. Both the main folder and the worktree have new commits. Before merging, StarBench needs Git to list the files it would add so it can avoid overwriting contents that were never committed. This Git version is too old to do that. Install Git 2.38 or later, restart StarBench, and try again.'
  ],
  [
    '没有并入主文件夹的提交。合并会覆盖 worktree 里这些还没提交的改动：{0}。标了 --skip-worktree 的文件，git 不会显示它的改动，也没有动它。想提交的，先取消标记（git update-index --no-skip-worktree 文件名），再提交。不想提交的，先另外保存一份，再取消标记、把文件恢复成提交里的内容。然后再试一次。并入以后，可以重新标记，再把改动放回去。',
    '沒有併入主資料夾的提交。合併會覆蓋 worktree 裡這些還沒提交的改動：{0}。標了 --skip-worktree 的檔案，git 不會顯示它的改動，也沒有動它。想提交的，先取消標記（git update-index --no-skip-worktree 檔名），再提交。不想提交的，先另外儲存一份，再取消標記、把檔案還原成提交裡的內容。然後重試一次。併入以後，可以重新標記，再把改動放回去。',
    'The main folder’s commits were not merged. Merging would overwrite these uncommitted changes in the worktree: {0}. Git does not show changes to files marked --skip-worktree and has left them alone. To commit them, clear the flag (git update-index --no-skip-worktree filename), then commit. Otherwise, save a separate copy, clear the flag, and restore their committed contents. Then try again. Once the merge is complete, you can set the flag again and put your changes back.'
  ],
  [
    '还什么都没删：{0} 是一个链接{1}。StarBench 不会顺着链接去删除，因为那边的东西不一定是 worktree「{2}」的。先把这个链接改名，或者只删链接本身、不要删它指向的内容，再删除一次。',
    '還什麼都沒刪：{0} 是一個連結{1}。StarBench 不會順著連結去刪除，因為那邊的東西不一定是 worktree「{2}」的。先把這個連結改名，或者只刪連結本身、不要刪它指向的內容，再刪除一次。',
    'Nothing was deleted. {0} is a link{1}. StarBench will not delete through a link because its destination may not belong to worktree “{2}”. Rename the link, or remove only the link itself and keep its target intact, then try deleting again.'
  ],
  [
    '建不了这个 worktree：它在仓库里面的 .starbench\\worktrees\\{0} 下，里面有文件的路径会超过 Windows 的上限（260 个字符）。可以给 worktree 起一个短一点的名字，把仓库移到短一点的路径下，或者让 git 使用长路径（git config --global core.longpaths true）。已经建出来的部分清理掉了。',
    '建不了這個 worktree：它在儲存庫裡面的 .starbench\\worktrees\\{0} 下，裡面有檔案的路徑會超過 Windows 的上限（260 個字元）。可以給 worktree 起一個短一點的名稱，把儲存庫移到短一點的路徑下，或者讓 git 使用長路徑（git config --global core.longpaths true）。已經建出來的部分清理掉了。',
    'The worktree could not be created. A file inside .starbench\\worktrees\\{0} in the repository would exceed the Windows path limit of 260 characters. Choose a shorter worktree name, move the repository to a shorter path, or enable long paths in Git (git config --global core.longpaths true). StarBench cleaned up the partially created worktree.'
  ],
  [
    '这个文件夹本身就是一个 worktree，或者是别的仓库里的子模块。worktree 要从仓库自己的文件夹建。',
    '這個資料夾本身就是一個 worktree，或者是別的儲存庫中的子模組。worktree 要從儲存庫自己的資料夾建。',
    'This folder is itself a worktree or a submodule of another repository. Create the worktree from the repository’s own folder.'
  ],
  ['这个文件夹不是 git 仓库。', '這個資料夾不是 git 儲存庫。', 'This folder is not a git repository.'],
  ['已经有一个叫 {0} 的 worktree 了，换一个名字。', '已經有一個叫 {0} 的 worktree 了，換一個名稱。', 'A worktree named {0} already exists. Choose a different name.'],
  [
    'git 分支 {0} 已经在了，是以前的一个 worktree 留下的。换一个名字。',
    'git 分支 {0} 已經在了，是以前的一個 worktree 留下的。換一個名稱。',
    'The Git branch {0} already exists. It was left by an earlier worktree. Choose a different name.'
  ],
  ['建议更新 Git for Windows', '建議更新 Git for Windows', 'Update Git for Windows'],
  [
    '这台电脑上的 Git for Windows 是 {0}。请使用 {1} 或更新的版本：更早的版本有 git 官方在 2026 年 11 月公布的安全问题。',
    '這台電腦上的 Git for Windows 是 {0}。請使用 {1} 或更新的版本：更早的版本有 git 官方在 2026 年 11 月公布的安全性問題。',
    'This computer has Git for Windows {0}. Please use Git for Windows {1} or later. Earlier versions have security issues that the Git project disclosed in November 2026.'
  ],
  ['这个版本不再提醒', '這個版本不再提醒', 'Don\'t remind me about this version']
] as const
