// Interface copy in Simplified Chinese, Traditional Chinese (Taiwan), and English.
export const worktree = [
  ['个文件', '個檔案', 'files'],
  ['{0} 等 {1} {2}', '{0} 等 {1} {2}', '{0} and others ({1} {2} in total)'],
  ['worktree 文件夹不在了', 'worktree 資料夾不在了', 'Worktree folder missing'],
  [
    'worktree 文件夹还在，但已经失效',
    'worktree 資料夾還在，但已經失效',
    'Worktree folder still exists but is no longer valid'
  ],
  [
    '这个会话的 worktree 文件夹已经不在了（被删掉或移走了），里面还没提交的改动也跟着一起不在了。已经提交的内容还在它的 git 分支上。',
    '這個對話的 worktree 資料夾已經不在了（被刪掉或移走了），裡面還沒提交的改動也跟著一起不在了。已經提交的內容還在它的 git 分支上。',
    'This conversation’s worktree folder was deleted or moved. Its uncommitted changes are gone with it. Committed content is still on its Git branch.'
  ],
  [
    '这个会话的 worktree 文件夹还在，里面的文件也都在，但 git 写在里面的 .git 文件不见了（或者指向的不是这个仓库），git 不再把它当作 worktree，所以不能再提交或合并。',
    '這個對話的 worktree 資料夾還在，裡面的檔案也都在，但 git 寫在裡面的 .git 檔案不見了（或者指向的不是這個儲存庫），git 不再把它當作 worktree，所以不能再提交或合併。',
    'The worktree folder and its files remain, but the .git file Git placed there is missing or points to another repository. Git no longer recognizes it as a worktree, so it cannot be committed or merged.'
  ],
  ['没有可以合并的改动', '沒有可以合併的改動', 'No changes to merge'],
  [
    '主文件夹已经有这个 worktree 提交过的全部内容。',
    '主資料夾已經有這個 worktree 提交過的全部內容。',
    'The main folder already contains everything committed in this worktree.'
  ],
  ['有冲突，没有合并', '有衝突，沒有合併', 'Not merged: there are conflicts'],
  [
    '主文件夹之后有了新的提交，和这里的改动在这些文件上冲突：{0}。两边都没有动。可以让模型处理：对它说“把主文件夹的提交并进来，解决冲突”，之后再合并。',
    '主資料夾之後有了新的提交，和這裡的改動在這些檔案上衝突：{0}。兩邊都沒有動。可以讓模型處理：對它說「把主資料夾的提交併進來，解決衝突」，之後再合併。',
    'The main folder has new commits that conflict with changes here in these files: {0}. Neither side was changed. You can ask the model, “Merge the main folder’s commits into this worktree and resolve the conflicts.” Once it finishes, try the merge again.'
  ],
  [
    '主文件夹里有内容会被覆盖或删掉，没有合并',
    '主資料夾裡有內容會被覆蓋或刪掉，沒有合併',
    'Not merged: contents in the main folder would be overwritten or deleted'
  ],
  [
    '这些内容在主文件夹里改过还没提交，或者挡在合并要用到的位置上（被 git 忽略的也算，末尾带 / 的是整个文件夹），合并会覆盖或删掉它们：{0}。先把它们提交或移开，再合并。',
    '這些內容在主資料夾裡改過還沒提交，或者擋在合併要用到的位置上（被 git 忽略的也算，末尾帶 / 的是整個資料夾），合併會覆蓋或刪掉它們：{0}。先把它們提交或移開，再合併。',
    'These paths in the main folder contain uncommitted changes or block paths needed by the merge. This includes ignored files. A trailing / means the whole folder. Merging would overwrite or delete them: {0}. Commit or move them aside before merging.'
  ],
  ['个', '個', 'items'],
  [
    '主文件夹里有文件夹其实是链接，没有合并',
    '主資料夾裡有資料夾其實是連結，沒有合併',
    'Not merged: some folders in the main folder are links'
  ],
  [
    '合并要在主文件夹的这些文件夹里删除文件，但它们其实是链接：{0}。{1}再合并。',
    '合併要在主資料夾的這些資料夾裡刪除檔案，但它們其實是連結：{0}。{1}再合併。',
    'The merge needs to delete files in these folders in the main folder, but they are links: {0}. {1}Then merge again.'
  ],
  ['这些文件里还留着冲突标记：{0}。', '這些檔案裡還留著衝突標記：{0}。', 'Conflict markers remain in these files: {0}. '],
  [
    '这些文件有冲突，但没有标记可改（二进制文件，或者有一边把它删了），还没有选定保留哪一边：{0}。',
    '這些檔案有衝突，但沒有標記可改（二進位檔案，或者有一邊把它刪了），還沒有選定保留哪一邊：{0}。',
    'These conflicting files have no markers to edit (they are binary or one side deleted them). No side has been chosen yet: {0}. '
  ],
  ['worktree 里有一次合并还没完成', 'worktree 裡有一次合併還沒完成', 'A merge is still in progress in the worktree'],
  [
    '{0}{1}让模型解决并提交之后再合并。',
    '{0}{1}讓模型解決並提交之後再合併。',
    '{0}{1}Ask the model to resolve the conflicts and commit before merging.'
  ],
  [
    'worktree 不在它自己的分支上，没有合并',
    'worktree 不在它自己的分支上，沒有合併',
    'Not merged: the worktree is not on its own branch'
  ],
  [
    '这个 worktree 现在在分支 {0} 上，不是应用给它建的 {1}。这里显示的提交和改动是 {1} 上的，合并过去的却会是 {0} 上的，所以没有合并，也没有提交。请在 worktree 里切回 {1}（git switch {1}），再合并。',
    '這個 worktree 現在在分支 {0} 上，不是應用程式為它建的 {1}。這裡顯示的提交和變更是 {1} 上的，合併過去的卻會是 {0} 上的，所以沒有合併，也沒有提交。請在 worktree 裡切回 {1}（git switch {1}），再合併。',
    'This worktree is on the branch {0}, not on {1}, the branch StarBench created for it. The commits and changes shown here are those of {1}, but a merge would bring over what is on {0}. Nothing was merged or committed. Switch the worktree back to {1} (git switch {1}), then merge.'
  ],
  [
    '这个 worktree 现在不在任何分支上（游离的 HEAD），它所在的提交和 {0} 上的不是一回事。这里显示的提交和改动是按 {0} 算的，合并过去的会不一样，所以没有合并，也没有提交。请在 worktree 里切回 {0} 再合并；游离时提交过的内容，切走以前先建一个分支留住。',
    '這個 worktree 現在不在任何分支上（游離的 HEAD），它所在的提交和 {0} 上的不是一回事。這裡顯示的提交和變更是按 {0} 算的，合併過去的會不一樣，所以沒有合併，也沒有提交。請在 worktree 裡切回 {0} 再合併；游離時提交過的內容，切走以前先建一個分支留住。',
    'This worktree is on no branch (a detached HEAD), at commits that are not those of {0}. The commits and changes shown here are counted by {0}, and a merge would bring over something else. Nothing was merged or committed. Switch the worktree back to {0}, then merge. If you committed while it was detached, create a branch for those commits before you switch away.'
  ],
  [
    'worktree 有了变化，没有合并',
    'worktree 有了變化，沒有合併',
    'Not merged: the worktree has changed'
  ],
  [
    '这个 worktree 所在的提交和刚才显示的不一样了：可能有别的程序在里面提交过，或者切换了分支。现在显示的是最新的状态，请看过以后再合并。',
    '這個 worktree 所在的提交和剛才顯示的不一樣了：可能有別的程式在裡面提交過，或者切換了分支。現在顯示的是最新的狀態，請看過以後再合併。',
    'This worktree is at a different commit than the one shown a moment ago. Another program may have committed in it or switched its branch. What is shown now is its latest state. Look at it, then merge.'
  ],
  ['主文件夹有了变化，没有合并', '主資料夾有了變化，沒有合併', 'Not merged: the main folder has changed'],
  [
    '主文件夹和刚才显示的不一样了：换到了别的分支，或者有了新的提交，可能是别的程序（比如编辑器）做的。现在显示的是最新的状态，请看过以后再合并。',
    '主資料夾和剛才顯示的不一樣了：換到了別的分支，或者有了新的提交，可能是別的程式（例如編輯器）做的。現在顯示的是最新的狀態，請看過以後再合併。',
    'The main folder is not as it was shown a moment ago: it was switched to another branch, or got a new commit. Another program, such as an editor, may have done that. What is shown now is its latest state. Look at it, then merge.'
  ],
  [
    '主文件夹不在任何 git 分支上，没有合并',
    '主資料夾不在任何 git 分支上，沒有合併',
    'Not merged: the main folder is not on any Git branch'
  ],
  [
    '主文件夹现在是“游离的 HEAD”。先在主文件夹里切回一个分支。',
    '主資料夾現在是「游離的 HEAD」。先在主資料夾裡切回一個分支。',
    'The main folder has a detached HEAD. Switch to a branch in the main folder first.'
  ],
  [
    '主文件夹自己正合并到一半，没有合并',
    '主資料夾自己正合併到一半，沒有合併',
    'Not merged: the main folder has an unfinished operation of its own'
  ],
  [
    '主文件夹里有一次合并、变基或类似的操作还没完成。先把它做完或放弃。',
    '主資料夾裡有一次合併、變基或類似的操作還沒完成。先把它做完或放棄。',
    'A merge, rebase, or similar operation is unfinished in the main folder. Finish or abort it first.'
  ],
  ['{0}，没有合并', '{0}，沒有合併', '{0}. No merge was performed'],
  ['已合并，但有文件要看一下', '已合併，但有檔案要看一下', 'Merged, but some files need checking'],
  ['这个 worktree 的改动已经合并进主文件夹的 {0}。', '這個 worktree 的改動已經合併進主資料夾的 {0}。', 'The changes of this worktree were merged into {0} in the main folder.'],
  [
    '但这些文件没能变成合并之后的样子：{0}。它们可能正被别的程序打开着。应用没有动它们：关掉那个程序以后，在主文件夹里用 git status 看一下。',
    '但這些檔案沒能變成合併之後的樣子：{0}。它們可能正被別的程式開著。應用程式沒有動它們：關閉那個程式以後，在主資料夾裡用 git status 看一下。',
    'But these files could not be brought to their state after the merge: {0}. Another program may have them open. StarBench did not touch them. Close that program, then run git status in the main folder to check.'
  ],
  ['没有合并，但主文件夹里有文件被改动了', '沒有合併，但主資料夾裡有檔案被改動了', 'Not merged, but files in the main folder were changed'],
  [
    '没有合并：git 中途停下了，主文件夹还在原来的提交上。但停下之前，git 已经改动了这些文件（改成了合并之后的样子、新加进来，或者删掉了）：{0}。应用没有再动它们，所以主文件夹现在和它的提交不一样。可能有文件正被别的程序打开着：关掉那个程序以后，先在主文件夹里用 git status 看一下；这些改动还在的话，再合并会被它们挡住。git 的说明：{1}',
    '沒有合併：git 中途停下了，主資料夾還在原來的提交上。但停下之前，git 已經改動了這些檔案（改成了合併之後的樣子、新加進來，或者刪掉了）：{0}。應用程式沒有再動它們，所以主資料夾現在和它的提交不一樣。可能有檔案正被別的程式開著：關閉那個程式以後，先在主資料夾裡用 git status 看一下；這些改動還在的話，再合併會被它們擋住。git 的說明：{1}',
    'Not merged. Git stopped partway, and the main folder is still at its original commit. Before it stopped, Git had already changed these files (brought them to their state after the merge, added them, or deleted them): {0}. StarBench did not touch them again, so the main folder now differs from its commit. Another program may have a file open. Close that program, then run git status in the main folder to check first. While these changes remain, merging again will be blocked by them. Git reported: {1}'
  ],
  [
    '没有合并：git 出错停下了，主文件夹还在原来的提交上。git 的说明：{0}',
    '沒有合併：git 出錯停下了，主資料夾還在原來的提交上。git 的說明：{0}',
    'Not merged. Git stopped with an error, and the main folder is still at its original commit. Git reported: {0}'
  ],
  ['这次合并不能撤回了', '這次合併不能復原了', 'This merge can no longer be undone'],
  ['已撤回这次合并，但有文件要看一下', '已復原這次合併，但有檔案要看一下', 'Merge undone, but some files need checking'],
  [
    '但这些文件没能恢复成合并之前的样子：{0}。它们可能正被别的程序打开着。应用没有动它们：关掉那个程序以后，在主文件夹里用 git status 看一下。',
    '但這些檔案沒能還原成合併之前的樣子：{0}。它們可能正被別的程式開著。應用程式沒有動它們：關閉那個程式以後，在主資料夾裡用 git status 看一下。',
    'But these files were not restored to their state before the merge: {0}. Another program may have them open. StarBench did not touch them. Close that program, then run git status in the main folder to check.'
  ],
  [
    '应用没能检查这次合并涉及的文件现在的样子，请在主文件夹里用 git status 看一下。没能检查的原因：{0}',
    '應用程式沒能檢查這次合併涉及的檔案現在的樣子，請在主資料夾裡用 git status 看一下。沒能檢查的原因：{0}',
    'StarBench could not check the current state of the files involved in this merge. Run git status in the main folder to check. Reason: {0}'
  ],
  [
    '这次合并没有撤回：git 中途停下了，主文件夹还在合并之后的提交上。但停下之前，git 已经改动了这些文件（改回合并之前的样子，或者删掉了）：{0}。应用没有再动它们。可能有文件正被别的程序打开着：关掉那个程序以后，在主文件夹里用 git status 看一下；这些改动还在的话，再点「撤回」可能会被它们挡住。git 的说明：{1}',
    '這次合併沒有復原：git 中途停下了，主資料夾還在合併之後的提交上。但停下之前，git 已經改動了這些檔案（改回合併之前的樣子，或者刪掉了）：{0}。應用程式沒有再動它們。可能有檔案正被別的程式開著：關閉那個程式以後，在主資料夾裡用 git status 看一下；這些改動還在的話，再點「復原」可能會被它們擋住。git 的說明：{1}',
    'This merge was not undone. Git stopped partway, and the main folder is still at the commit after the merge. Before it stopped, Git had already changed these files (restored them to their state before the merge, or deleted them): {0}. StarBench did not touch them again. Another program may have a file open. Close that program, then run git status in the main folder to check. While these changes remain, Undo may be blocked by them. Git reported: {1}'
  ],
  ['看不出 {0} 现在是什么。', '看不出 {0} 現在是什麼。', 'StarBench cannot tell what {0} is now.'],
  [
    '{0} 现在是链接或类似的东西，应用不经过它去看里面的文件。',
    '{0} 現在是連結或類似的東西，應用程式不經過它去看裡面的檔案。',
    '{0} is now a link or something similar. StarBench does not look at files through it.'
  ],
  [
    '主文件夹已经不在这次合并停下的地方：之后有了新的提交，或者换到了别的 git 分支。',
    '主資料夾已經不在這次合併停下的地方：之後有了新的提交，或者換到了別的 git 分支。',
    'The main folder is no longer at the end of this merge. New commits were made or the Git branch changed.'
  ],
  [
    '主文件夹里有未提交的改动挡着。git 的说明：{0}',
    '主資料夾裡有未提交的改動擋著。git 的說明：{0}',
    'Uncommitted changes in the main folder are in the way. Git reported: {0}'
  ],
  ['（没有说明）', '（沒有說明）', '(no explanation)'],
  [
    '撤回要用到主文件夹里的这些位置，但那里已经有没提交到这个仓库的内容，或者看不出是什么：{0}。末尾带 / 的是整个文件夹。撤回的话，git 可能会直接覆盖或删掉它们；如果挡着的是链接，还可能清空它指向的文件夹。先把它们移走或改名，再撤回。',
    '復原要用到主資料夾裡的這些位置，但那裡已經有沒提交到這個儲存庫的內容，或者看不出是什麼：{0}。末尾帶 / 的是整個資料夾。復原的話，git 可能會直接覆蓋或刪掉它們；如果擋著的是連結，還可能清空它指向的資料夾。先把它們移走或改名，再復原。',
    'Undo needs these paths in the main folder, but they contain data not committed to this repository or their contents could not be identified: {0}. A trailing / means the whole folder. If you undo, Git may overwrite or delete them directly. If a link is in the way, Git could even empty the folder it points to. Move or rename them before undoing.'
  ],
  [
    '撤回要在主文件夹的这些文件夹里恢复或删除文件，但它们其实是链接：{0}。{1}再撤回。',
    '復原要在主資料夾的這些資料夾裡還原或刪除檔案，但它們其實是連結：{0}。{1}再復原。',
    'Undo needs to restore or delete files in these folders in the main folder, but they are links: {0}. {1}Then undo.'
  ],
  ['{0}之后就可以使用 worktree。', '{0}之後就可以使用 worktree。', '{0} You can then use a worktree.'],
  [
    '这个会话会在仓库的一个 worktree 里进行：模型改的是仓库的一份副本，做完再合并回来。再点一次关闭。',
    '這個對話會在儲存庫的一個 worktree 裡進行：模型改的是儲存庫的一份複本，做完再合併回來。再點一次關閉。',
    'This conversation will use a worktree in the repository. The model changes a copy, which you can merge back when finished. Click again to turn off.'
  ],
  [
    '让这个会话在仓库的一个 worktree 里进行：模型改的是仓库的一份副本，做完再合并回来。',
    '讓這個對話在儲存庫的一個 worktree 裡進行：模型改的是儲存庫的一份複本，做完再合併回來。',
    'Use a worktree in the repository for this conversation. The model changes a copy, which you can merge back when finished.'
  ],
  ['在 worktree 里进行', '在 worktree 裡進行', 'Use a worktree'],
  ['worktree 的名字', 'worktree 的名稱', 'Worktree name'],
  ['worktree 的名字：{0}，点击修改', 'worktree 的名稱：{0}，點選修改', 'Worktree name: {0}. Click to edit'],
  [
    '已经有一个叫 {0} 的 worktree 或 git 分支了，换一个名字。',
    '已經有一個叫 {0} 的 worktree 或 git 分支了，換一個名稱。',
    'A worktree or Git branch already uses the name {0}. Choose another name.'
  ],
  [
    '这个 worktree 的名字，也是它的 git 分支 starbench/… 的名字。点击修改：小写字母、数字和连字符。',
    '這個 worktree 的名稱，也是它的 git 分支 starbench/… 的名稱。點選修改：小寫字母、數字和連字元。',
    'The worktree name is also its Git branch name under starbench/…. Click to edit. Use lowercase letters, numbers, and hyphens.'
  ],
  ['允许在这个仓库里运行 git 吗？', '允許在這個儲存庫中執行 git 嗎？', 'Allow Git to run in this repository?'],
  [
    '建立和合并 worktree 要运行 git。git 会照仓库的 .git 文件夹做事：那里可以指定要运行的程序（例如钩子和过滤器），也可以让 git 去用别处的文件。StarBench 每次运行 git 之前都会检查这个文件夹，发现不认识或不安全的内容就不运行，并告诉你是哪一项。这是多一层防护，不能保证挡住所有做法。',
    '建立和合併 worktree 需要執行 git。git 會依照儲存庫的 .git 資料夾執行操作。這個資料夾可以指定要執行的程式（例如掛鉤和篩選器），也能讓 git 使用其他位置的檔案。StarBench 每次執行 git 前都會檢查這個資料夾。如果發現無法辨識或不安全的內容，就不執行 git，並告訴你是哪一項。這是一層額外的防護，無法保證攔下所有情況。',
    'Creating and merging worktrees requires Git. Git follows the repository’s .git folder, which can specify programs to run (such as hooks and filters) or direct Git to use files elsewhere. Before each Git run, StarBench checks this folder. If it finds anything unrecognized or unsafe, it does not run Git and tells you which item it was. This extra check cannot catch every case.'
  ],
  [
    '只对你了解来历、而且别人改不了的仓库这样做。之后可以在 设置 → 通用 里收回。',
    '只對你瞭解來歷、而且別人改不了的儲存庫這樣做。之後可以在 設定 → 一般 裡收回。',
    'Allow this only for repositories whose origins you know and that other people cannot modify. You can revoke permission later under Settings → General.'
  ],
  ['允许运行 git', '允許執行 git', 'Allow Git'],
  [
    '{0}删除这个会话时，如果还留着文件或没合并的提交，会先问你。',
    '{0}刪除這個對話時，如果還留著檔案或沒合併的提交，會先問你。',
    '{0} If files or unmerged commits remain when you delete this conversation, StarBench will ask first.'
  ],
  ['未提交：{0} 个文件', '未提交：{0} 個檔案', 'Uncommitted files: {0}'],
  ['还没合并的提交：{0} 个', '還沒合併的提交：{0} 個', 'Unmerged commits: {0}'],
  ['主文件夹有而这里没有的提交：{0} 个', '主資料夾有而這裡沒有的提交：{0} 個', 'Commits in the main folder missing here: {0}'],
  ['有一次合并还没完成（{0} 个文件冲突）', '有一次合併還沒完成（{0} 個檔案衝突）', 'A merge is in progress (conflicting files: {0})'],
  ['没有未合并的改动', '沒有未合併的改動', 'No unmerged changes'],
  ['{0} 个文件有改动', '{0} 個檔案有改動', 'Changed files: {0}'],
  ['{0} 个提交还没合并', '{0} 個提交還沒合併', 'Unmerged commits: {0}'],
  ['这个仓库里现在不能运行 git', '這個儲存庫中現在不能執行 git', 'Git cannot run in this repository right now'],
  [
    '你在设置里收回了允许。worktree 还在，重新允许之后才能查看状态、合并或删除。',
    '你在設定裡收回了允許。worktree 還在，重新允許之後才能查看狀態、合併或刪除。',
    'You revoked permission in Settings. The worktree remains, but checking its status, merging, or deleting it requires allowing Git again.'
  ],
  ['看不了 worktree 的状态', '看不了 worktree 的狀態', 'Could not check worktree status'],
  ['看不了 worktree 的状态：{0}', '看不了 worktree 的狀態：{0}', 'Could not check worktree status: {0}'],
  ['正在查看 worktree 的状态…', '正在查看 worktree 的狀態…', 'Checking worktree status…'],
  ['{0}，不能合并。', '{0}，不能合併。', '{0}. Cannot merge.'],
  [
    '主文件夹不在任何 git 分支上，不能合并。',
    '主資料夾不在任何 git 分支上，不能合併。',
    'The main folder is not on a Git branch. Cannot merge.'
  ],
  ['这一轮结束后才能合并。', '這一輪結束後才能合併。', 'Wait for this turn to finish before merging.'],
  ['正在合并…', '正在合併…', 'Merging…'],
  [
    '这个 worktree 里没有主文件夹还没有的改动。',
    '這個 worktree 裡沒有主資料夾還沒有的改動。',
    'The main folder already has all the changes in this worktree.'
  ],
  [
    '把这个 worktree 的改动合并进主文件夹的 {0} 分支。没提交的改动会先提交；主文件夹里没提交的改动不会被覆盖。',
    '把這個 worktree 的改動合併進主資料夾的 {0} 分支。沒提交的改動會先提交；主資料夾裡沒提交的改動不會被覆蓋。',
    'Merge this worktree’s changes into branch {0} in the main folder. Uncommitted worktree changes will be committed first. Uncommitted changes in the main folder will not be overwritten.'
  ],
  ['工作文件夹：{0}\ngit 分支：starbench/{1}', '工作資料夾：{0}\ngit 分支：starbench/{1}', 'Working folder: {0}\nGit branch: starbench/{1}'],
  [
    '重新允许 StarBench 在这个仓库里运行 git。',
    '重新允許 StarBench 在這個儲存庫中執行 git。',
    'Allow StarBench to run Git in this repository again.'
  ],
  ['允许运行 git…', '允許執行 git…', 'Allow Git…'],
  ['合并到 {0}', '合併到 {0}', 'Merge into {0}'],
  ['主文件夹', '主資料夾', 'Main folder'],
  ['改', '改', 'Modified'],
  ['删', '刪', 'Deleted'],
  ['撤回于 {0}', '復原於 {0}', 'Undone at {0}'],
  ['{0} 回到合并之前 · {1}', '{0} 回到合併之前 · {1}', '{0} restored to its pre-merge state · {1}'],
  ['合并于 {0}', '合併於 {0}', 'Merged at {0}'],
  ['{0} 个文件，{1} 个提交 · {2}', '{0} 個檔案，{1} 個提交 · {2}', 'Files: {0} · Commits: {1} · {2}'],
  [
    '把主文件夹退回这次合并之前。worktree 里的提交不动，之后还可以再合并。',
    '把主資料夾退回這次合併之前。worktree 裡的提交不動，之後還可以再合併。',
    'Restore the main folder to its state before this merge. Worktree commits are preserved and can be merged again later.'
  ],
  ['… 还有 {0} 个文件', '… 還有 {0} 個檔案', '… Additional files: {0}'],
  ['解锁并删除这个 worktree 吗？', '解鎖並刪除這個 worktree 嗎？', 'Unlock and delete this worktree?'],
  [
    'worktree「{0}」被你用 git worktree lock 锁住了{1}。里面没有还没合并的改动。删除会话会把它解锁，再连同它的 git 分支一起删掉。',
    'worktree「{0}」被你用 git worktree lock 鎖住了{1}。裡面沒有還沒合併的改動。刪除對話會把它解鎖，再連同它的 git 分支一起刪掉。',
    'You locked worktree “{0}” with git worktree lock{1}. It has no unmerged changes. Deleting the conversation will unlock the worktree and delete it along with its Git branch.'
  ],
  ['（当时写的原因：{0}）', '（當時寫的原因：{0}）', ' (reason given: {0})'],
  ['解锁并删除', '解鎖並刪除', 'Unlock and delete'],
  ['；它的 git 分支上还有 {0} 个还没合并的提交', '；它的 git 分支上還有 {0} 個還沒合併的提交', '. Unmerged commits on its Git branch: {0}'],
  ['连同 worktree 一起删除吗？', '連同 worktree 一起刪除嗎？', 'Delete the worktree as well?'],
  [
    'worktree「{0}」已经失效，但它的文件夹里还留着 {1}，git 已经分不出其中哪些是还没提交的改动{2}。删除会话会把{3}一并删掉，不能恢复。',
    'worktree「{0}」已經失效，但它的資料夾裡還留著 {1}，git 已經分不出其中哪些是還沒提交的改動{2}。刪除對話會把{3}一併刪掉，不能還原。',
    'Worktree “{0}” is no longer valid, but its folder still contains {1}. Git can no longer tell which files have uncommitted changes{2}. Deleting the conversation will also permanently delete {3}.'
  ],
  ['文件夹和这个分支', '資料夾和這個分支', 'the folder and this branch'],
  ['这个文件夹连同里面的文件', '這個資料夾連同裡面的檔案', 'this folder and the files in it'],
  ['删除并丢弃文件和提交', '刪除並丟棄檔案和提交', 'Delete and discard files and commits'],
  ['删除并丢弃这些文件', '刪除並丟棄這些檔案', 'Delete and discard these files'],
  [
    '里有还没合并的改动：{0} 个文件，{1} 个提交。{2}{3}',
    '裡有還沒合併的改動：{0} 個檔案，{1} 個提交。{2}{3}',
    ' has unmerged changes (files: {0}, commits: {1}).{2}{3}'
  ],
  ['里面还有', '裡面還有', ' It also contains '],
  ['里有', '裡有', ' contains '],
  [
    'worktree「{0}」{1}{2}删除会话会把它们一并丢弃，{3}不能恢复。',
    'worktree「{0}」{1}{2}刪除對話會把它們一併丟棄，{3}不能還原。',
    'Worktree “{0}”{1}{2} Deleting the conversation will also permanently discard these contents, {3}with no way to recover them.'
  ],
  [
    '包括子模块自己的改动和提交，',
    '包括子模組自己的改動和提交，',
    'including the submodule’s own changes and commits, '
  ],
  ['删除并丢弃改动', '刪除並丟棄改動', 'Delete and discard changes'],
  ['删除并丢弃这些内容', '刪除並丟棄這些內容', 'Delete and discard these contents'],
  [
    'git 可能会把文件写到链接指向的位置，也可能在删掉里面的文件时，把链接也一起删掉。链接没了以后，文件夹里其他提交过的文件会显示为“已删除”，下一次提交就会把它们也删掉，所以不要只移走链接。先把链接换成真正的文件夹，里面放上同样的文件，',
    'git 可能會把檔案寫到連結指向的位置，也可能在刪掉裡面的檔案時，把連結也一起刪掉。連結沒了以後，資料夾裡其他提交過的檔案會顯示為「已刪除」，下一次提交就會把它們也刪掉，所以不要只移走連結。先把連結換成真正的資料夾，裡面放上同樣的檔案，',
    'Git may write files at the link’s destination or remove the link along with the files it deletes. Without the link, other committed files in that folder will appear as deleted and the next commit will delete them too. Do not just move the link aside. Replace it with a real folder containing the same files. '
  ],
  ['会话“{0}”{1}', '對話「{0}」{1}', 'conversation “{0}”{1}'],
  ['（已归档）', '（已封存）', ' (archived)'],
  ['一个正在新建的会话', '一個正在新建的對話', 'a conversation being created'],
  [
    '其中 {0} 个文件已标记为不让 git 检查改动（assume-unchanged 或 skip-worktree）：它们改过，或者查不出有没有改过。应用的状态里看不到它们，合并也不会带上。',
    '其中 {0} 個檔案已標記為不讓 git 檢查改動（assume-unchanged 或 skip-worktree）：它們改過，或者查不出有沒有改過。應用程式的狀態裡看不到它們，合併也不會帶上。',
    ' Git skips change checks on {0} of these files (assume-unchanged or skip-worktree). Each marked file has changed or could not be checked. Marked files are absent from the app’s status and will not be included in a merge.'
  ],
  [
    '其中 {0} 个 git 看不到，比如「{1}」。可能是路径太长、文件夹名以点或空格结尾、名字里有坏掉的字符、文件夹打不开，或者它就叫 .git。应用的状态里没有它们，合并也不会带上。',
    '其中 {0} 個 git 看不到，比如「{1}」。可能是路徑太長、資料夾名以點或空格結尾、名稱裡有壞掉的字元、資料夾無法開啟，或者它就叫 .git。應用程式的狀態裡沒有它們，合併也不會帶上。',
    ' Git cannot see {0} of them, such as “{1}”. The path may be too long, a folder name may end in a dot or space, a name may contain invalid characters, a folder may be unreadable, or it may be named .git. They are absent from the app’s status and will not be included in a merge.'
  ],
  [
    '子模块的内容，或者已经暂存的子模块改动。应用不检查子模块，里面可能有还没提交或推送的改动。',
    '子模組的內容，或者已經暫存的子模組改動。應用程式不檢查子模組，裡面可能有還沒提交或推送的改動。',
    'submodule contents or staged submodule changes. StarBench does not inspect submodules. They may contain uncommitted or unpushed changes.'
  ],
  [
    '所在的仓库用 reftable 保存 git 引用，应用数不到只属于这个 worktree 的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交。',
    '所在的儲存庫用 reftable 儲存 git 參照，應用程式數不到只屬於這個 worktree 的參照（例如 bisect、rebase 留下的）指著哪些提交，可能有只在這裡的提交。',
    ' is in a repository that keeps Git references in reftable. StarBench cannot count which commits the references of this worktree alone (such as those left by bisect or rebase) point to, so some commits may exist only here.'
  ],
  [
    '它所在的仓库用 reftable 保存 git 引用，应用数不到只属于这个 worktree 的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交。',
    '它所在的儲存庫用 reftable 儲存 git 參照，應用程式數不到只屬於這個 worktree 的參照（例如 bisect、rebase 留下的）指著哪些提交，可能有只在這裡的提交。',
    ' It is in a repository that keeps Git references in reftable. StarBench cannot count which commits the references of this worktree alone (such as those left by bisect or rebase) point to, so some commits may exist only here.'
  ],
  ['{0} 个以上的文件', '{0} 個以上的檔案', 'at least {0} files'],
  ['{0} 个文件', '{0} 個檔案', '{0} files'],
  ['1 个文件', '1 個檔案', '1 file'],
  ['这个会话', '這個對話', 'this conversation'],
  ['会话“{0}”', '對話「{0}」', 'conversation “{0}”'],
  ['再删除', '再刪除', 'then delete it'],
  ['再删除这个工作区', '再刪除這個工作區', 'then delete this workspace'],
  [
    '{0}在 worktree「{1}」里进行，删掉它要运行 git，而你在设置里收回了对这个仓库的允许。打开这个会话，在输入框上面那条栏里点“允许运行 git…”，{2}。',
    '{0}在 worktree「{1}」裡進行，刪掉它要執行 git，而你在設定裡收回了對這個儲存庫的允許。開啟這個對話，在輸入框上面那條欄裡點「允許執行 git…」，{2}。',
    'Worktree “{1}” is used by {0}. Deleting the conversation requires Git, but you revoked permission for this repository in Settings. Open the conversation and select “Allow Git…” in the bar above the message box, {2}.'
  ],
  [' 等', ' 等', ' and others'],
  ['这个会话在 worktree{0}里进行', '這個對話在 worktree{0}裡進行', 'This conversation uses worktree {0}'],
  ['这个工作区里有 1 个会话在 worktree 里进行（{0}）', '這個工作區裡有 1 個對話在 worktree 裡進行（{0}）', 'This workspace has 1 conversation using worktree {0}'],
  [
    '这个工作区里有 {0} 个会话在 worktree 里进行（{1}）',
    '這個工作區裡有 {0} 個對話在 worktree 裡進行（{1}）',
    'This workspace has {0} conversations using worktrees ({1})'
  ],
  ['它的', '它的', 'its'],
  ['它们的', '它們的', 'their'],
  ['{0} 里有没有还没合并的改动', '{0} 裡有沒有還沒合併的改動', 'whether there are unmerged changes in {0}'],
  ['这些 worktree', '這些 worktree', 'these worktrees'],
  [' worktree', ' worktree', 'the worktree'],
  [
    '{0}，但现在找不到{1}仓库：{2}。仓库可能被删掉、改了名字或者移走了，也可能是所在的磁盘或网络位置连不上，所以没法检查{3}。',
    '{0}，但現在找不到{1}儲存庫：{2}。儲存庫可能被刪掉、改了名稱或者移走了，也可能是所在的磁碟或網路位置連不上，所以沒法檢查{3}。',
    '{0}, but {1} repository is unavailable: {2}. It may have been deleted, renamed, or moved, or its disk or network location may be disconnected. StarBench cannot check {3}.'
  ],
  [
    '如果只是磁盘或网络位置没连上，先取消，连上以后再删除，应用就会照常检查。',
    '如果只是磁碟或網路位置沒連上，先取消，連上以後再刪除，應用程式就會照常檢查。',
    'If the disk or network location is just disconnected, cancel first. Reconnect it and try deleting again so StarBench can run its usual checks.'
  ],
  [
    '{0}，但去{1}仓库（{2}）的路上有链接，而你还没有信任它现在通向的位置。应用没有去看那里，所以不知道{3}。',
    '{0}，但去{1}儲存庫（{2}）的路上有連結，而你還沒有信任它現在通往的位置。應用程式沒有去看那裡，所以不知道{3}。',
    '{0}, but the path to {1} repository ({2}) includes a link whose current destination you have not trusted. StarBench did not access it, so it cannot tell {3}.'
  ],
  [
    '如果是你自己移动了仓库，先取消，在{0}里发一条消息，看过现在的位置并选择信任，再删除，应用就会照常检查。',
    '如果是你自己移動了儲存庫，先取消，在{0}裡發一條訊息，看過現在的位置並選擇信任，再刪除，應用程式就會照常檢查。',
    'If you moved the repository yourself, cancel and send a message in {0}. Review the current location and trust it, then try deleting again so StarBench can run its usual checks.'
  ],
  ['其中一个会话', '其中一個對話', 'one of those conversations'],
  [
    '{0}，但{1}仓库（{2}）已经不是原来的 git 仓库了：里面的 .git 被删掉或移走了，或者那里换成了别的文件夹。所以没法检查{3}。',
    '{0}，但{1}儲存庫（{2}）已經不是原本的 git 儲存庫了：裡面的 .git 被刪掉或移走了，或者那裡換成了別的資料夾。所以沒法檢查{3}。',
    '{0}, but {1} repository ({2}) is no longer the original Git repository. Its .git was removed or moved, or the folder was replaced. StarBench cannot check {3}.'
  ],
  [
    '如果只是暂时移走了 .git 或这个文件夹，先取消，放回去以后再删除，应用就会照常检查。',
    '如果只是暫時移走了 .git 或這個資料夾，先取消，放回去以後再刪除，應用程式就會照常檢查。',
    'If .git or the folder was moved temporarily, cancel and put it back. Try deleting again so StarBench can run its usual checks.'
  ],
  [
    'worktree 要是还在，会留在仓库里的 .starbench/worktrees/{0}，它的 git 分支是 {1}',
    'worktree 要是還在，會留在儲存庫中的 .starbench/worktrees/{0}，它的 git 分支是 {1}',
    'if the worktree still exists, it will remain at .starbench/worktrees/{0} in the repository with its Git branch {1}'
  ],
  [
    '这些 worktree 要是还在，会留在仓库里的 .starbench/worktrees，它们的 git 分支叫 {0}',
    '這些 worktree 要是還在，會留在儲存庫中的 .starbench/worktrees，它們的 git 分支叫 {0}',
    'if these worktrees still exist, they will remain under .starbench/worktrees in the repository with Git branches named {0}'
  ],
  ['名字', '名稱', 'name'],
  ['只删除这个会话吗？', '只刪除這個對話嗎？', 'Delete only this conversation?'],
  ['删除工作区和里面的会话吗？', '刪除工作區和裡面的對話嗎？', 'Delete this workspace and its conversations?'],
  [
    '确认后只删除{0}，不能恢复。磁盘上的文件都不会动：{1}，以后要你自己用 git 处理。',
    '確認後只刪除{0}，不能還原。磁碟上的檔案都不會動：{1}，以後要你自己用 git 處理。',
    'Confirming permanently deletes only {0}. No files on disk will be touched: {1}. You will need to handle them with Git yourself later.'
  ],
  ['工作区和它列出的 {0} 个会话', '工作區和它列出的 {0} 個對話', 'the workspace and every conversation it lists ({0} in total)'],
  ['只删除会话', '只刪除對話', 'Delete conversation only'],
  ['删除工作区和会话', '刪除工作區和對話', 'Delete workspace and conversations'],
  [
    ' worktree「{0}」里有没有还没合并的改动',
    ' worktree「{0}」裡有沒有還沒合併的改動',
    ' whether worktree “{0}” contains unmerged changes'
  ],
  [
    '现在找不到这个会话的仓库（{0}），没法检查{1}。',
    '現在找不到這個對話的儲存庫（{0}），沒法檢查{1}。',
    'This conversation’s repository ({0}) is unavailable. StarBench cannot check{1}.'
  ],
  [
    '去这个会话的仓库（{0}）的路上有链接，而你还没有信任它现在通向的位置，所以没有检查{1}。',
    '去這個對話的儲存庫（{0}）的路上有連結，而你還沒有信任它現在通往的位置，所以沒有檢查{1}。',
    'The path to this conversation’s repository ({0}) includes a link whose current destination you have not trusted. StarBench did not check{1}.'
  ],
  [
    '这个会话的仓库（{0}）已经不是原来的 git 仓库了，没法检查{1}。',
    '這個對話的儲存庫（{0}）已經不是原本的 git 儲存庫了，沒法檢查{1}。',
    'This conversation’s repository ({0}) is no longer the original Git repository. StarBench cannot check{1}.'
  ],
  [
    '{0}从这个会话自己的菜单里删除它：那里会问你要不要只删除会话。',
    '{0}從這個對話自己的選單裡刪除它：那裡會問你要不要只刪除對話。',
    '{0} Delete it from the conversation’s own menu. You will be asked whether to delete only the conversation.'
  ],
  [
    '{0}的仓库现在又能检查了，所以什么都没有删除。先取消，再删除一次，应用会照常检查 worktree「{1}」。',
    '{0}的儲存庫現在又能檢查了，所以什麼都沒有刪除。先取消，再刪除一次，應用程式會照常檢查 worktree「{1}」。',
    'The repository for {0} can be checked again, so nothing was deleted. Cancel and try deleting again. StarBench will run its usual checks on worktree “{1}”.'
  ],
  ['{0}也在用它', '{0}也在用它', '{0} also uses it'],
  [
    '还有别的会话在用它们，例如{0}在用「{1}」',
    '還有別的對話在用它們，例如{0}在用「{1}」',
    'other conversations still use them. For example, {0} uses “{1}”'
  ],
  ['它', '它', 'the worktree'],
  ['它们', '它們', 'the worktrees'],
  [
    '用{0}的会话都删除之后，worktree 才会一起删掉，里面有还没合并的改动时会先问你。',
    '用{0}的對話都刪除之後，worktree 才會一起刪掉，裡面有還沒合併的改動時會先問你。',
    ' StarBench will delete {0} only after the last conversation using each one has been deleted. If there are unmerged changes, StarBench will ask first.'
  ],
  [
    '{0}里没有记下「{1}」是 worktree（旧版本的应用保存会话时会漏掉），所以删除那个会话时不会一起删掉它。不再需要它时，在仓库的文件夹里打开终端，用 git worktree remove 删除。',
    '{0}裡沒有記下「{1}」是 worktree（舊版本的應用程式儲存對話時會漏掉），所以刪除那個對話時不會一起刪掉它。不再需要它時，在儲存庫的資料夾裡開啟終端機，用 git worktree remove 刪除。',
    ' The record for {0} does not identify “{1}” as a worktree (older versions sometimes omitted this when saving a conversation). Deleting that conversation will leave the worktree in place. When it is no longer needed, open a terminal in the repository folder and remove it with git worktree remove.'
  ],
  ['worktree{0}还留着', 'worktree{0}還留著', 'Worktrees kept: {0}'],
  [
    '{0}，所以这次只删除了会话，没有动 worktree 和{1}的 git 分支。{2}{3}',
    '{0}，所以這次只刪除了對話，沒有動 worktree 和{1}的 git 分支。{2}{3}',
    'StarBench deleted only conversation records because {0}. It left {1} in place, along with each associated Git branch.{2}{3}'
  ],
  [
    '没有找到 git。安装 Git，并确认 git.exe 所在的文件夹在 PATH 里，然后重新启动 StarBench。',
    '沒有找到 git。安裝 Git，並確認 git.exe 所在的資料夾在 PATH 裡，然後重新啟動 StarBench。',
    'Git was not found. Install Git, make sure the folder containing git.exe is in PATH, then restart StarBench.'
  ]
] as const
