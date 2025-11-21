import { CstNode, DefaultValueConverter, GrammarAST, ValueType } from "langium";

export class EvoalValueConverter extends DefaultValueConverter {
    protected override runConverter(rule: GrammarAST.AbstractRule, input: string, cstNode: CstNode): ValueType {
        if (rule.name === 'StringOrId') {      
            if (input.startsWith("'")) {
                return input.slice(1, -1);
            }
            return input;
        } else if (rule.name === 'QualifiedName') {
            return input.replaceAll("'", "");
        }
        else {
            return super.runConverter(rule, input, cstNode);
        }
    }
}